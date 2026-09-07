import { CurrentUserDto } from '@/users/dto/user.dto';
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserDto | undefined, ctx: ExecutionContext): unknown => {
    // 1. Cast request context to Record to prevent inheriting 'any' from Express/Fastify
    const request = ctx.switchToHttp().getRequest<Record<string, unknown>>();
    const rawUser = request['user'];

    // 2. Validate and narrow rawUser type safely
    if (typeof rawUser !== 'object' || rawUser === null) {
      return undefined;
    }

    // 3. Perform type-safe property lookup if key is specified
    if (data) {
      return rawUser[data];
    }

    // 4. Return complete CurrentUserDto object
    return rawUser;
  },
);
