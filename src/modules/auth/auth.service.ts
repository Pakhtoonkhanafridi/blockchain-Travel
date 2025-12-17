import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    if (!email) throw new UnauthorizedException('INVALID_EMAIL');

    const role = email === 'admin@blocktravel.local' ? 'ADMIN' : 'USER';

    const user = await this.prisma.user.upsert({
      where: { email },
      update: {
        walletAddress: dto.walletAddress?.toLowerCase() ?? undefined,
        role,
      },
      create: {
        email,
        walletAddress: dto.walletAddress?.toLowerCase() ?? undefined,
        role,
      },
    });

    const token = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        walletAddress: user.walletAddress,
        role: user.role,
      },
    };
  }

  async requireAdmin(userRole: string) {
    if (userRole !== 'ADMIN') throw new UnauthorizedException('ADMIN_ONLY');
  }
}
