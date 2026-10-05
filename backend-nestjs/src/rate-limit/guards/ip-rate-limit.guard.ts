import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IpRateLimitData } from '../constants/rate-limit.data';
import { RateLimitService } from '../rate-limit.service';

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  static readonly KEY = 'ip-rate-limit';
  constructor(
    private readonly rateLimitService: RateLimitService,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const limitData = this.reflector.get<IpRateLimitData>(IpRateLimitGuard.KEY, context.getHandler());
    if (!limitData) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const ip = req.ip;
    const allowed = await this.rateLimitService.isAllowed(`ip:${ip}`, limitData.limit, limitData.windowSec);
    if (!allowed) {
      throw new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
