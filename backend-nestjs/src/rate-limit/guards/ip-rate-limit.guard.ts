import { ExceptionMessages } from '@/shared/data/common.constant';
import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RateLimitData } from '../constants/rate-limit.data';
import { RateLimitService } from '../rate-limit.service';

/**
 * IP-based rate limiting guard for NestJS applications
 * This guard restricts requests based on the client's IP address to prevent abuse
 */
@Injectable()
export class IpRateLimitGuard implements CanActivate {
  /**
   * Static key used to identify rate limit configuration in route handlers
   */
  static readonly KEY = 'ip-rate-limit';

  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Retrieve rate limit configuration from route handler metadata
    const limitData = this.reflector.get<RateLimitData>(IpRateLimitGuard.KEY, context.getHandler());

    // If no rate limiting config found, allow the request
    if (!limitData) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const ip = req.ip;

    // Generate a unique key for rate limiting (IP + extra identifier)
    const extraKey = limitData.extraKey || `${context.getClass().name}-${context.getHandler().name}`;

    // Check if the request is allowed based on rate limiting rules
    const allowed = await this.rateLimitService.isAllowed(
      `ip:${ip}:${extraKey}`, // Key for tracking requests by IP and handler
      limitData.limit, // Maximum number of requests allowed
      limitData.windowSec, // Time window in seconds for rate limiting
    );

    // If not allowed, throw a too many requests exception
    if (!allowed) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
