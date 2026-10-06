import { SetMetadata } from '@nestjs/common';
import { IpRateLimitGuard } from '../guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from '../guards/user-rate-limit.guard';

export type IpRateLimitData = {
  limit: number;
  windowSec: number;
};

export const IpRateLimit = (limit: number, windowSec: number) =>
  SetMetadata(IpRateLimitGuard.KEY, { limit, windowSec });

export const UserRateLimit = (limit: number, windowSec: number) =>
  SetMetadata(UserRateLimitGuard.KEY, { limit, windowSec });
