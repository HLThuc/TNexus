export class RedisKey {
  static readonly telemetryQueue = 'telemetry:queue';
  static readonly telemetryHkeyCounter = 'telemetry:counter';
  static telemetryLimit(deviceId: string): string {
    return `tllm:${deviceId}`;
  }
}

export const RedisChannel = {
  FLUSH_TELEMETRY: 'flush-telemetry-chanel',
} as const;

export type RedisChannel = (typeof RedisChannel)[keyof typeof RedisChannel];
