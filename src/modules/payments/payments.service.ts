import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../prisma/prisma.service';
import { bigIntToString } from '../../utils/serialize';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async initiate(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('BOOKING_NOT_FOUND');
    if (booking.userId !== userId) throw new ForbiddenException('FORBIDDEN');

    const escrowContract = this.config.get<string>('ESCROW_CONTRACT_ADDRESS') ?? '';
    const usdcToken = this.config.get<string>('USDC_TOKEN_ADDRESS') ?? '';
    if (!escrowContract || !usdcToken) {
      throw new BadRequestException('CONTRACTS_NOT_CONFIGURED');
    }

    const platformFeeBps = Number(this.config.get<string>('PLATFORM_FEE_BPS') ?? '250');

    const intent = await this.prisma.paymentIntent.create({
      data: {
        userId,
        bookingId,
        status: 'REQUIRES_ACTION',
        amount: booking.totalAmount,
        platformFeeBps,
        platformFeeAmt: booking.platformFee,
      },
    });

    return {
      paymentIntentId: intent.id,
      bookingId: booking.id,
      bookingHash: booking.bookingHash,
      escrowContract,
      usdcToken,
      chainId: Number(this.config.get<string>('CHAIN_ID') ?? '31337'),
      airlineWallet: booking.airlineWallet,
      amount: bigIntToString(intent.amount),
      platformFeeBps,
      platformFee: bigIntToString(intent.platformFeeAmt),
      status: intent.status,
    };
  }

  async confirm(userId: string, paymentIntentId: string, txHash: string) {
    const intent = await this.prisma.paymentIntent.findUnique({
      where: { id: paymentIntentId },
      include: { booking: true },
    });

    if (!intent) throw new NotFoundException('PAYMENT_INTENT_NOT_FOUND');
    if (intent.userId !== userId) throw new ForbiddenException('FORBIDDEN');

    const updated = await this.prisma.paymentIntent.update({
      where: { id: intent.id },
      data: {
        status: 'SUBMITTED',
        payTxHash: txHash.toLowerCase(),
      },
    });

    await this.prisma.booking.update({
      where: { id: intent.bookingId },
      data: { status: 'PAYMENT_PENDING' },
    });

    return {
      paymentIntentId: updated.id,
      status: updated.status,
      payTxHash: updated.payTxHash,
      bookingId: intent.bookingId,
    };
  }
}
