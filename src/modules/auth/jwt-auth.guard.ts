import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type AuthUser = {
  userId: string;
  role: 'USER' | 'ADMIN';
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('MISSING_TOKEN');
    }

    const token = header.slice('Bearer '.length);

    const payload = await this.jwt.verifyAsync<{ sub: string; role: 'USER' | 'ADMIN' }>(token);

    req.user = {
      userId: payload.sub,
      role: payload.role,
    } satisfies AuthUser;

    return true;
  }
}
