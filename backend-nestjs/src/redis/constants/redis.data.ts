export type RedisPubSubOnMsgCb = (channel: string, message: string) => unknown;
export interface RedisSubscription {
  channel: string;
  unsubscribe: () => Promise<void>;
}

declare module 'ioredis' {
  interface RedisCommander {
    hgetallexp(key: string, ttlSeconds: number): Promise<string[] | null>;
    getDeviceByToken(key: string, ttlSeconds: string): Promise<string[] | null>;
    checkRateLimit(
      currKey: string,
      prevKey: string,
      limit: number,
      windowMs: number,
      windowSec: number,
      now: number,
      raiseValue: number,
    ): Promise<number>;
    acquireLockAndGetVal(lockKey: string, lockVal: string): Promise<[string | null, string | null]>;
    checkTelemetryLimit(hkey: string, ...args: (string | number)[]): Promise<number>;
  }
}

export type RedisType = 'common' | 'telemetry';
