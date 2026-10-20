import { SetMetadata } from '@nestjs/common';
import { DeviceRateLimitGuard } from '../guards/device-rate-limit.guard';
import { IpRateLimitGuard } from '../guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from '../guards/user-rate-limit.guard';

export type RateLimitData = {
  limit: number;
  windowSec: number;
  extraKey: string;
};

export const IpRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(IpRateLimitGuard.KEY, { limit, windowSec, extraKey });

export const UserRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(UserRateLimitGuard.KEY, { limit, windowSec, extraKey });

export const DeviceRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(DeviceRateLimitGuard.KEY, { limit, windowSec, extraKey });
