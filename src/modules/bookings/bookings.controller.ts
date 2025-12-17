import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard, type AuthUser } from '../auth/jwt-auth.guard';
import { bigIntToString } from '../../utils/serialize';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingsService } from './bookings.service';

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post('create')
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateBookingDto) {
    const booking = await this.bookings.createBooking(user.userId, dto);
    return {
      id: booking.id,
      bookingHash: booking.bookingHash,
      status: booking.status,
      origin: booking.origin,
      destination: booking.destination,
      travelDate: booking.travelDate,
      airlineCode: booking.airlineCode,
      flightNumber: booking.flightNumber,
      currency: booking.currency,
      baseFare: bigIntToString(booking.baseFare),
      taxes: bigIntToString(booking.taxes),
      platformFee: bigIntToString(booking.platformFee),
      totalAmount: bigIntToString(booking.totalAmount),
      airlineWallet: booking.airlineWallet,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const booking = await this.bookings.getBookingForUser(user.userId, id);
    const latestPayment = booking.payments?.[0] ?? null;
    return {
      id: booking.id,
      bookingHash: booking.bookingHash,
      status: booking.status,
      origin: booking.origin,
      destination: booking.destination,
      travelDate: booking.travelDate,
      airlineCode: booking.airlineCode,
      flightNumber: booking.flightNumber,
      currency: booking.currency,
      baseFare: bigIntToString(booking.baseFare),
      taxes: bigIntToString(booking.taxes),
      platformFee: bigIntToString(booking.platformFee),
      totalAmount: bigIntToString(booking.totalAmount),
      airlineWallet: booking.airlineWallet,
      payment: latestPayment
        ? {
            id: latestPayment.id,
            status: latestPayment.status,
            payTxHash: latestPayment.payTxHash,
            releaseTxHash: latestPayment.releaseTxHash,
            refundTxHash: latestPayment.refundTxHash,
          }
        : null,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    };
  }
}
