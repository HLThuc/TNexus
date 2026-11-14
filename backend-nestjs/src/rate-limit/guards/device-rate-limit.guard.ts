import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum } from '@/users/constants/user.data';
import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RateLimitData } from '../constants/rate-limit.data';
import { RateLimitService } from '../rate-limit.service';

@Injectable()
export class DeviceRateLimitGuard implements CanActivate {
  static readonly KEY = 'device-rate-limit';
  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const limitData = this.reflector.get<RateLimitData>(DeviceRateLimitGuard.KEY, context.getHandler());
    if (!limitData) return true;
    const rq = context.switchToHttp().getRequest<Request>();
    if (!rq || !rq.params.deviceId || typeof rq.params.deviceId !== 'string') return true;
    const user = rq.user as JwtPayload;
    if (!user || !user.id || user.role !== UserRoleEnum.USER) return true;
    const extraKey = limitData.extraKey || `${context.getClass().name}-${context.getHandler().name}`;
    const allowed = await this.rateLimitService.isAllowed(
      `device:${rq.params.deviceId}:${extraKey}`,
      limitData.limit,
      limitData.windowSec,
    );
    if (!allowed) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
