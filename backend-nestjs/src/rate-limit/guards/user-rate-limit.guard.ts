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
 * A guard that applies rate limiting to user requests based on their ID.
 * This prevents abuse by limiting how many times a user can make requests
 * within a given time window.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  /**
   * Static key used to identify this guard in metadata
   */
  static readonly KEY = 'user-rate-limit';

  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Get rate limit configuration from metadata
    const limitData = this.reflector.get<RateLimitData>(UserRateLimitGuard.KEY, context.getHandler());

    // If no rate limiting is configured for this endpoint, allow the request
    if (!limitData) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user as JwtPayload;

    // Only apply rate limiting to authenticated user requests
    if (!user || !user.id || user.role !== UserRoleEnum.USER) return true;

    // Generate a unique key for this request (can be overridden by extraKey)
    const extraKey = limitData.extraKey || `${context.getClass().name}-${context.getHandler().name}`;
    let limit = appConfig.rateLimit.default.user.limit;
    let windowSec = appConfig.rateLimit.default.user.windowSec;

    if (limitData.planKey) {
      const limitConfig = appConfig.rateLimit.entries[limitData.planKey];
      if (limitConfig && limitConfig.user) {
        limit = limitConfig.user.limit;
        windowSec = limitConfig.user.windowSec;
      }
    }
    // Check if the current user is allowed to make this request
    const allowed = await this.rateLimitService.isAllowed(RateLimitKeyUtil.byUser(user.id, extraKey), limit, windowSec);

    // If not allowed, throw a too many requests exception
    if (!allowed) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
