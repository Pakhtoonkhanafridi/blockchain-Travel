import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { keccak256, toUtf8Bytes } from 'ethers';

import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseToMinorUnits(amount: string, decimals: number): bigint {
    const normalized = amount.trim();
    if (!/^(\d+)(\.\d+)?$/.test(normalized)) {
      throw new Error('INVALID_AMOUNT');
    }

    const [whole, fraction = ''] = normalized.split('.');
    const frac = (fraction + '0'.repeat(decimals)).slice(0, decimals);
    return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac || '0');
  }

  private computeBookingHash(bookingId: string): string {
    return keccak256(toUtf8Bytes(bookingId)).toLowerCase();
  }

  async createBooking(userId: string, dto: CreateBookingDto) {
    // Amounts are stored in minor units (USDC = 6 decimals)
    const decimals = 6;
    const baseFare = this.parseToMinorUnits(dto.baseFare, decimals);
    const taxes = this.parseToMinorUnits(dto.taxes, decimals);

    const feeBps = Number(process.env.PLATFORM_FEE_BPS ?? '250');
    if (Number.isNaN(feeBps) || feeBps < 0 || feeBps > 2000) {
      throw new Error('INVALID_PLATFORM_FEE_BPS');
    }

    const subtotal = baseFare + taxes;
    const platformFee = (subtotal * BigInt(feeBps)) / 10_000n;
    const totalAmount = subtotal + platformFee;

    const bookingId = randomUUID();
    const bookingHash = this.computeBookingHash(bookingId);

    return this.prisma.booking.create({
      data: {
        id: bookingId,
        bookingHash,
        userId,
        status: 'INITIATED',
        origin: dto.origin,
        destination: dto.destination,
        travelDate: dto.travelDate,
        airlineCode: dto.airlineCode,
        flightNumber: dto.flightNumber,
        currency: dto.currency,
        baseFare,
        taxes,
        platformFee,
        totalAmount,
        airlineWallet: dto.airlineWallet.toLowerCase(),
      },
    });
  }

  async getBookingForUser(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!booking) throw new NotFoundException('BOOKING_NOT_FOUND');
    if (booking.userId !== userId) throw new ForbiddenException('FORBIDDEN');

    return booking;
  }

  async getBookingByHash(bookingHash: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { bookingHash: bookingHash.toLowerCase() },
    });
    if (!booking) throw new NotFoundException('BOOKING_NOT_FOUND');
    return booking;
  }

  async updateStatusByHash(bookingHash: string, status: string) {
    return this.prisma.booking.update({
      where: { bookingHash: bookingHash.toLowerCase() },
      data: { status: status as any },
    });
  }
}
