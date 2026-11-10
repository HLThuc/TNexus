import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum } from '@/users/constants/user.data';
import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RateLimitData } from '../constants/rate-limit.data';
import { RateLimitService } from '../rate-limit.service';

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  static readonly KEY = 'user-rate-limit';
  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const data = this.reflector.get<RateLimitData>(UserRateLimitGuard.KEY, context.getHandler());
    if (!data) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user as JwtPayload;
    if (!user || !user.id || user.role !== UserRoleEnum.USER) return true;
    const extraKey = data.extraKey || `${context.getClass().name}-${context.getHandler().name}`;
    const allowed = await this.rateLimitService.isAllowed(`user-${user.id}-${extraKey}`, data.limit, data.windowSec);
    if (!allowed) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
