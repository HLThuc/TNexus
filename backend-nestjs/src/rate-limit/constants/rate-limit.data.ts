import { SetMetadata } from '@nestjs/common';
import { IpRateLimitGuard } from '../guards/ip-rate-limit.guard';

export type IpRateLimitData = {
  limit: number;
  windowSec: number;
};

export const IpRateLimit = (limit: number, windowSec: number) =>
  SetMetadata(IpRateLimitGuard.KEY, { limit, windowSec });
