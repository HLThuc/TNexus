import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { CurrentUserDto } from 'src/users/user.dto';

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserDto | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    return data ? user?.[data] : user;
  },
);
