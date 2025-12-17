import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Contract } from 'ethers';

import { PrismaService } from '../prisma/prisma.service';
import { BlockchainService } from '../blockchain/blockchain.service';

@Injectable()
export class SettlementService implements OnModuleInit {
  private readonly logger = new Logger(SettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchain: BlockchainService,
  ) {}

  async onModuleInit() {
    // Start chain event listener and settlement loop
    await this.blockchain.startEventListener();

    setInterval(() => {
      this.runSettlementLoop().catch((err) => {
        this.logger.error(err);
      });
    }, 5000);

    setInterval(() => {
      this.runReconciliationLoop().catch((err) => {
        this.logger.error(err);
      });
    }, 7000);
  }

  private async runSettlementLoop() {
    if (!this.canOperate()) return;

    // Find payments confirmed on-chain but not yet released
    const intents = await this.prisma.paymentIntent.findMany({
      where: {
        status: 'CONFIRMED',
        releaseTxHash: null,
      },
      include: { booking: true },
      take: 10,
    });

    for (const intent of intents) {
      // Move booking to ticket issued (demo shortcut)
      if (intent.booking.status === 'PAYMENT_CONFIRMED') {
        await this.prisma.booking.update({
          where: { id: intent.bookingId },
          data: { status: 'TICKET_ISSUED' },
        });
      }

      await this.submitRelease(intent.id, intent.booking.bookingHash);
    }
  }

  private canOperate(): boolean {
    try {
      this.blockchain.getOperatorEscrowContract();
      return true;
    } catch {
      return false;
    }
  }

  private getEscrowRead(): Contract | null {
    try {
      return this.blockchain.getEscrowReadContract();
    } catch {
      return null;
    }
  }

  private async runReconciliationLoop() {
    const provider = this.blockchain.getProvider();
    const escrow = this.getEscrowRead();
    if (!escrow) return;

    // 1) User payment txs
    const submitted = await this.prisma.paymentIntent.findMany({
      where: {
        status: 'SUBMITTED',
        payTxHash: { not: null },
      },
      include: { booking: true },
      take: 10,
    });

    for (const intent of submitted) {
      const txHash = intent.payTxHash;
      if (!txHash) continue;

      const receipt = await provider.getTransactionReceipt(txHash);
      if (!receipt) continue;

      if (receipt.status === 0) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'FAILED' },
        });
        await this.prisma.booking.update({
          where: { id: intent.bookingId },
          data: { status: 'FAILED' },
        });
        continue;
      }

      const bookingHash = intent.booking.bookingHash.toLowerCase();
      const matched = receipt.logs.some((l) => {
        if (l.address.toLowerCase() !== escrow.target.toString().toLowerCase()) return false;
        try {
          const parsed = escrow.interface.parseLog(l);
          return parsed?.name === 'PaymentReceived' && String(parsed.args.bookingId).toLowerCase() === bookingHash;
        } catch {
          return false;
        }
      });

      if (matched) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'CONFIRMED' },
        });
        await this.prisma.booking.update({
          where: { id: intent.bookingId },
          data: { status: 'PAYMENT_CONFIRMED' },
        });
      }
    }

    // 2) Release txs
    const releases = await this.prisma.paymentIntent.findMany({
      where: {
        releaseTxHash: { not: null },
        status: { notIn: ['RELEASED', 'REFUNDED', 'FAILED'] },
      },
      include: { booking: true },
      take: 10,
    });

    for (const intent of releases) {
      const txHash = intent.releaseTxHash;
      if (!txHash) continue;

      const receipt = await provider.getTransactionReceipt(txHash);
      if (!receipt) continue;

      if (receipt.status === 0) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'FAILED' },
        });
        await this.prisma.settlement.updateMany({
          where: { bookingId: intent.bookingId },
          data: { status: 'FAILED' },
        });
        continue;
      }

      const bookingHash = intent.booking.bookingHash.toLowerCase();
      const matched = receipt.logs.some((l) => {
        if (l.address.toLowerCase() !== escrow.target.toString().toLowerCase()) return false;
        try {
          const parsed = escrow.interface.parseLog(l);
          return parsed?.name === 'FundsReleased' && String(parsed.args.bookingId).toLowerCase() === bookingHash;
        } catch {
          return false;
        }
      });

      if (matched) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'RELEASED' },
        });
        await this.prisma.booking.update({
          where: { id: intent.bookingId },
          data: { status: 'SETTLED_WITH_AIRLINE' },
        });
        await this.prisma.settlement.updateMany({
          where: { bookingId: intent.bookingId },
          data: { status: 'CONFIRMED' },
        });
      }
    }

    // 3) Refund txs
    const refunds = await this.prisma.paymentIntent.findMany({
      where: {
        refundTxHash: { not: null },
        status: { notIn: ['REFUNDED', 'FAILED'] },
      },
      include: { booking: true },
      take: 10,
    });

    for (const intent of refunds) {
      const txHash = intent.refundTxHash;
      if (!txHash) continue;

      const receipt = await provider.getTransactionReceipt(txHash);
      if (!receipt) continue;

      if (receipt.status === 0) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'FAILED' },
        });
        continue;
      }

      const bookingHash = intent.booking.bookingHash.toLowerCase();
      const matched = receipt.logs.some((l) => {
        if (l.address.toLowerCase() !== escrow.target.toString().toLowerCase()) return false;
        try {
          const parsed = escrow.interface.parseLog(l);
          return parsed?.name === 'RefundIssued' && String(parsed.args.bookingId).toLowerCase() === bookingHash;
        } catch {
          return false;
        }
      });

      if (matched) {
        await this.prisma.paymentIntent.update({
          where: { id: intent.id },
          data: { status: 'REFUNDED' },
        });
        await this.prisma.booking.update({
          where: { id: intent.bookingId },
          data: { status: 'REFUNDED' },
        });
      }
    }
  }

  private async submitRelease(paymentIntentId: string, bookingHash: string) {
    let operatorEscrow: Contract;
    try {
      operatorEscrow = this.blockchain.getOperatorEscrowContract();
    } catch {
      return;
    }

    const intent = await this.prisma.paymentIntent.findUnique({
      where: { id: paymentIntentId },
      include: { booking: true },
    });
    if (!intent) return;
    if (intent.releaseTxHash) return;

    // Create settlement record if missing
    const existing = await this.prisma.settlement.findFirst({
      where: { bookingId: intent.bookingId },
    });

    if (!existing) {
      const airlineAmount = intent.amount - intent.platformFeeAmt;
      await this.prisma.settlement.create({
        data: {
          bookingId: intent.bookingId,
          airlineWallet: intent.booking.airlineWallet,
          airlineAmount,
          platformFee: intent.platformFeeAmt,
          status: 'PENDING',
        },
      });
    }

    const tx = await operatorEscrow.release(bookingHash);

    await this.prisma.paymentIntent.update({
      where: { id: intent.id },
      data: {
        releaseTxHash: tx.hash.toLowerCase(),
      },
    });

    await this.prisma.settlement.updateMany({
      where: { bookingId: intent.bookingId },
      data: {
        status: 'SUBMITTED',
        txHash: tx.hash.toLowerCase(),
      },
    });

    this.logger.log(`Submitted release booking=${bookingHash} tx=${tx.hash}`);
  }

  async refundBooking(bookingId: string, reasonCode: number) {
    const intent = await this.prisma.paymentIntent.findFirst({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
      include: { booking: true },
    });
    if (!intent) throw new Error('PAYMENT_INTENT_NOT_FOUND');

    const operatorEscrow = this.blockchain.getOperatorEscrowContract();
    const tx = await operatorEscrow.refund(intent.booking.bookingHash, reasonCode);

    await this.prisma.paymentIntent.update({
      where: { id: intent.id },
      data: {
        refundTxHash: tx.hash.toLowerCase(),
      },
    });

    return { txHash: tx.hash };
  }
}
