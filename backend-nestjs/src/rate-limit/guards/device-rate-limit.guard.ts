import { JwtPayload } from '@/auth/constants/auth.data';
import { appConfig } from '@/config/config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RateLimitData } from '../constants/rate-limit.data';
import { RateLimitService } from '../rate-limit.service';

/**
 * A guard that implements rate limiting based on device ID
 * This prevents abuse by limiting requests per device within a time window
 */
@Injectable()
export class DeviceRateLimitGuard implements CanActivate {
  /**
   * Static key used to identify this guard in metadata
   */
  static readonly KEY = 'device-rate-limit';

  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Get rate limit configuration from metadata
    const limitData = this.reflector.get<RateLimitData>(DeviceRateLimitGuard.KEY, context.getHandler());

    // If no rate limiting config found, allow the request
    if (!limitData) return true;

    const rq = context.switchToHttp().getRequest<Request>();

    // Validate request and device ID presence
    if (!rq || !rq.params.deviceId || typeof rq.params.deviceId !== 'string') {
      return true;
    }

    const user = rq.user as JwtPayload;

    // Check if user is valid and has proper role
    if (!user || !user.id || user.role !== UserRoleEnum.USER) {
      return true;
    }

    // Generate extra key for more specific rate limiting
    const extraKey = limitData.extraKey || `${context.getClass().name}-${context.getHandler().name}`;
    let limit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;

    if (limitData.planKey) {
      const limitConfig = appConfig.rateLimit.entries[limitData.planKey];
      if (limitConfig && limitConfig.device) {
        limit = limitConfig.device.limit;
        windowSec = limitConfig.device.windowSec;
      }
    }

    // Check if request is allowed based on device ID and rate limits
    const allowed = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(rq.params.deviceId, extraKey),
      limit,
      windowSec,
    );

    // If not allowed, throw too many requests exception
    if (!allowed) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
