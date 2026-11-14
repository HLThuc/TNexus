import { SetMetadata } from '@nestjs/common';
import { DeviceRateLimitGuard } from '../guards/device-rate-limit.guard';
import { IpRateLimitGuard } from '../guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from '../guards/user-rate-limit.guard';

export type RateLimitData = {
  limit: number;
  windowSec: number;
  extraKey: string;
};

export const RateLimitExtraKey = {
  GET_ATTRIBUTES: 'getattribute',
  SET_ATTRIBUTES: 'setatribute',
  SET_TELEMETRY: 'settelemetry',
  GET_TELEMETRY: 'gettelemetry',
} as const;

export type RateLimitExtraKey = (typeof RateLimitExtraKey)[keyof typeof RateLimitExtraKey];

export const RateLimitThreshold = {
  GET_ATTRIBUTES: 10,
  SET_ATTRIBUTES: 2,
  SET_TELEMETRY: 20,
  GET_TELEMETRY: 20,
} as const;

export type RateLimitThreshold = (typeof RateLimitThreshold)[keyof typeof RateLimitThreshold];

export const RateLimitWindowsSec = {
  GET_ATTRIBUTES: 10,
  SET_ATTRIBUTES: 2,
  SET_TELEMETRY: 2,
  GET_TELEMETRY: 20,
} as const;

export type RateLimitWindowsSec = (typeof RateLimitWindowsSec)[keyof typeof RateLimitWindowsSec];

export const IpRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(IpRateLimitGuard.KEY, { limit, windowSec, extraKey });

export const UserRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(UserRateLimitGuard.KEY, { limit, windowSec, extraKey });

export const DeviceRateLimit = (limit: number, windowSec: number, extraKey: string = '') =>
  SetMetadata(DeviceRateLimitGuard.KEY, { limit, windowSec, extraKey });
