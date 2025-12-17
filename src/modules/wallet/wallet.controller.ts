import { Controller, Get, UseGuards } from '@nestjs/common';
import { formatUnits } from 'ethers';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard, type AuthUser } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { BlockchainService } from '../blockchain/blockchain.service';

@Controller('wallet')
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chain: BlockchainService,
  ) {}

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.userId } });

    const walletAddress = dbUser?.walletAddress;
    if (!walletAddress) {
      return {
        walletAddress: null,
        usdc: {
          balance: '0',
          symbol: 'USDC',
          decimals: 6,
        },
      };
    }

    let usdc;
    try {
      usdc = this.chain.getUsdcReadContract();
    } catch {
      return {
        walletAddress,
        usdc: {
          balance: '0',
          symbol: 'USDC',
          decimals: 6,
        },
      };
    }

    const [bal, decimals, symbol] = await Promise.all([
      usdc.balanceOf(walletAddress),
      usdc.decimals(),
      usdc.symbol(),
    ]);

    return {
      walletAddress,
      usdc: {
        balance: formatUnits(bal, decimals),
        symbol,
        decimals,
      },
    };
  }
}
