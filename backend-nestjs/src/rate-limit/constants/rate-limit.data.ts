import { SetMetadata } from '@nestjs/common';
import { DeviceRateLimitGuard } from '../guards/device-rate-limit.guard';
import { IpRateLimitGuard } from '../guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from '../guards/user-rate-limit.guard';
import { RateLimitKey } from './rate-limit-key';

export type RateLimitData = {
  planKey: RateLimitKey;
  extraKey: string;
};

export const RateLimitExtraKey = {
  GET_ATTRIBUTES: 'getattribute',
  SET_ATTRIBUTES: 'setatribute',
  SET_TELEMETRY: 'settelemetry',
  GET_TELEMETRY: 'gettelemetry',
} as const;

export const IpRateLimit = (planKey: RateLimitKey, extraKey: string = '') =>
  SetMetadata(IpRateLimitGuard.KEY, { planKey, extraKey });

export const UserRateLimit = (planKey: RateLimitKey, extraKey: string = '') =>
  SetMetadata(UserRateLimitGuard.KEY, { planKey, extraKey });

export const DeviceRateLimit = (planKey: RateLimitKey, extraKey: string = '') =>
  SetMetadata(DeviceRateLimitGuard.KEY, { planKey, extraKey });
