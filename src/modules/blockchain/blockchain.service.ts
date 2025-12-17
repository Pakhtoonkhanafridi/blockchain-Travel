import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Contract, JsonRpcProvider, Wallet } from 'ethers';

import { PrismaService } from '../prisma/prisma.service';
import { PAYMENT_ESCROW_ABI, ERC20_ABI } from './escrow.abi';

@Injectable()
export class BlockchainService {
  private readonly logger = new Logger(BlockchainService.name);

  private readonly provider: JsonRpcProvider;
  private readonly escrowAddress: string;
  private readonly usdcAddress: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const rpcUrl = this.config.get<string>('RPC_URL') ?? 'http://127.0.0.1:8545';
    this.provider = new JsonRpcProvider(rpcUrl);

    this.escrowAddress = (this.config.get<string>('ESCROW_CONTRACT_ADDRESS') ?? '').toLowerCase();
    this.usdcAddress = (this.config.get<string>('USDC_TOKEN_ADDRESS') ?? '').toLowerCase();
  }

  getProvider() {
    return this.provider;
  }

  getEscrowReadContract(): Contract {
    if (!this.escrowAddress) throw new Error('ESCROW_CONTRACT_ADDRESS not set');
    return new Contract(this.escrowAddress, PAYMENT_ESCROW_ABI, this.provider);
  }

  getUsdcReadContract(): Contract {
    if (!this.usdcAddress) throw new Error('USDC_TOKEN_ADDRESS not set');
    return new Contract(this.usdcAddress, ERC20_ABI, this.provider);
  }

  getOperatorEscrowContract(): Contract {
    const pk = this.config.get<string>('OPERATOR_PRIVATE_KEY') ?? '';
    if (!pk) throw new Error('OPERATOR_PRIVATE_KEY not set');
    if (!this.escrowAddress) throw new Error('ESCROW_CONTRACT_ADDRESS not set');

    const wallet = new Wallet(pk, this.provider);
    return new Contract(this.escrowAddress, PAYMENT_ESCROW_ABI, wallet);
  }

  async startEventListener() {
    if (!this.escrowAddress) {
      this.logger.warn('ESCROW_CONTRACT_ADDRESS not set. Chain listener disabled.');
      return;
    }

    const escrow = this.getEscrowReadContract();

    escrow.on('PaymentReceived', async (bookingId: string, payer: string, airline: string, amount: bigint, event) => {
      try {
        await this.prisma.chainEvent.create({
          data: {
            txHash: event.log.transactionHash.toLowerCase(),
            logIndex: event.log.index,
            eventName: 'PaymentReceived',
            bookingHash: bookingId.toLowerCase(),
            payload: {
              bookingId,
              payer,
              airline,
              amount: amount.toString(),
            },
          },
        });
      } catch (e: any) {
        // unique constraint -> ignore
        return;
      }

      await this.prisma.paymentIntent.updateMany({
        where: {
          booking: { bookingHash: bookingId.toLowerCase() },
          status: { in: ['REQUIRES_ACTION', 'SUBMITTED'] },
        },
        data: {
          status: 'CONFIRMED',
        },
      });

      await this.prisma.booking.updateMany({
        where: { bookingHash: bookingId.toLowerCase() },
        data: { status: 'PAYMENT_CONFIRMED' },
      });

      this.logger.log(`PaymentReceived booking=${bookingId} payer=${payer} amount=${amount}`);
    });

    escrow.on('FundsReleased', async (bookingId: string, airline: string, airlineAmount: bigint, platformFee: bigint, event) => {
      try {
        await this.prisma.chainEvent.create({
          data: {
            txHash: event.log.transactionHash.toLowerCase(),
            logIndex: event.log.index,
            eventName: 'FundsReleased',
            bookingHash: bookingId.toLowerCase(),
            payload: {
              bookingId,
              airline,
              airlineAmount: airlineAmount.toString(),
              platformFee: platformFee.toString(),
            },
          },
        });
      } catch (e: any) {
        return;
      }

      await this.prisma.booking.updateMany({
        where: { bookingHash: bookingId.toLowerCase() },
        data: { status: 'SETTLED_WITH_AIRLINE' },
      });

      await this.prisma.paymentIntent.updateMany({
        where: {
          booking: { bookingHash: bookingId.toLowerCase() },
        },
        data: {
          status: 'RELEASED',
        },
      });

      await this.prisma.settlement.updateMany({
        where: {
          booking: { bookingHash: bookingId.toLowerCase() },
          status: { in: ['PENDING', 'SUBMITTED'] },
        },
        data: {
          status: 'CONFIRMED',
          txHash: event.log.transactionHash.toLowerCase(),
        },
      });

      this.logger.log(`FundsReleased booking=${bookingId} airline=${airline}`);
    });

    escrow.on('RefundIssued', async (bookingId: string, payer: string, amount: bigint, reasonCode: number, event) => {
      try {
        await this.prisma.chainEvent.create({
          data: {
            txHash: event.log.transactionHash.toLowerCase(),
            logIndex: event.log.index,
            eventName: 'RefundIssued',
            bookingHash: bookingId.toLowerCase(),
            payload: {
              bookingId,
              payer,
              amount: amount.toString(),
              reasonCode,
            },
          },
        });
      } catch (e: any) {
        return;
      }

      await this.prisma.booking.updateMany({
        where: { bookingHash: bookingId.toLowerCase() },
        data: { status: 'REFUNDED' },
      });

      await this.prisma.paymentIntent.updateMany({
        where: {
          booking: { bookingHash: bookingId.toLowerCase() },
        },
        data: {
          status: 'REFUNDED',
        },
      });

      this.logger.log(`RefundIssued booking=${bookingId} payer=${payer} amount=${amount}`);
    });

    this.logger.log('Blockchain event listener started');
  }
}
