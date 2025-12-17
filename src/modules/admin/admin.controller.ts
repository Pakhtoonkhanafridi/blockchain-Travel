import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard, type AuthUser } from '../auth/jwt-auth.guard';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettlementService } from '../settlement/settlement.service';
import { bigIntToString } from '../../utils/serialize';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly settlement: SettlementService,
  ) {}

  @Get('settlements')
  async settlements(@CurrentUser() user: AuthUser) {
    await this.auth.requireAdmin(user.role);

    const rows = await this.prisma.settlement.findMany({
      include: { booking: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return {
      settlements: rows.map((s) => ({
        id: s.id,
        status: s.status,
        txHash: s.txHash,
        airlineWallet: s.airlineWallet,
        airlineAmount: bigIntToString(s.airlineAmount),
        platformFee: bigIntToString(s.platformFee),
        booking: {
          id: s.booking.id,
          status: s.booking.status,
          bookingHash: s.booking.bookingHash,
          origin: s.booking.origin,
          destination: s.booking.destination,
          travelDate: s.booking.travelDate,
          airlineCode: s.booking.airlineCode,
          flightNumber: s.booking.flightNumber,
        },
        createdAt: s.createdAt,
      })),
    };
  }

  @Post('refund')
  async refund(
    @CurrentUser() user: AuthUser,
    @Query('bookingId') bookingId: string,
    @Query('reasonCode') reasonCode?: string,
  ) {
    await this.auth.requireAdmin(user.role);
    const code = Number(reasonCode ?? '1');
    return this.settlement.refundBooking(bookingId, code);
  }
}
