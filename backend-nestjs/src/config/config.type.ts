import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';

export interface RateLimitWindow {
  limit: number;
  windowSec: number;
}

export type RateLimitEntry = {
  user: RateLimitWindow;
  device: RateLimitWindow;
  ip: RateLimitWindow;
};

export type RateLimitConfig = {
  entries: Partial<Record<RateLimitKey, Partial<RateLimitEntry>>>;
  default: RateLimitEntry;
};

export type AppConfig = {
  rateLimit: RateLimitConfig;
};
