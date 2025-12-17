import { createParamDecorator, ExecutionContext } from '@nestjs/common';

import type { AuthUser } from './jwt-auth.guard';

export const CurrentUser = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  return req.user as AuthUser;
});
