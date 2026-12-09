import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';

export class RedisKey {
  static readonly telemetryQueue = 'telemetry:queue';
  static telemetryLimit(deviceId: string): string {
    return `tllm:${deviceId}`;
  }
  static attributeLimit(deviceId: string, scope: AttributeScopeEnum): string {
    return `attlm:${deviceId}:${scope}`;
  }
  static refreshToken(jti: string): string {
    return `refresh:${jti}`;
  }
  static registerEmailOtp(email: string): string {
    return `otp:${email}`;
  }
  static forgotPasswordToken(email: string): string {
    return `token:${email}`;
  }
  static cacheDeviceById(deviceId: string): string {
    return `dvid:${deviceId}`;
  }
  static cacheDeviceByToken(deviceToken: string): string {
    return `dvtk:${deviceToken}`;
  }
  static deviceOwner(deviceId: string): string {
    return `dvowner:${deviceId}`;
  }
  static rateLimit(key: string, windowSec: number): string {
    return `rlm:${key}:${windowSec}`;
  }
}

export const RedisChannel = {
  FLUSH_TELEMETRY: 'flush-telemetry-chanel',
} as const;

export type RedisChannel = (typeof RedisChannel)[keyof typeof RedisChannel];
