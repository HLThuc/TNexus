import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { randomUUID } from 'crypto';
import { TelemetryScopeEnum } from '../data/common.enum';

export class RedisKey {
  static readonly telemetryQueue = 'telemetry:queue';
  static readonly telemetryProcessingQueue = 'tl:pc:queue';
  static readonly telemetryKeyPrefix = 'tlq:';
  static userDeleted(userId: string): string {
    return `user:del:${userId}`;
  }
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
  static ruleThreshold(deviceId: string, scope: TelemetryScopeEnum | AttributeScopeEnum, metricName: string): string {
    return `threshold:${deviceId}:${scope}:${metricName}`;
  }
  static ruleMetadata(ruleId: string): string {
    return `rule:meta:${ruleId}`;
  }
  static genTelemetryKey(deviceId: string): string {
    return `${RedisKey.telemetryKeyPrefix}${deviceId}${randomUUID()}`;
  }
  static deviceLatestMetric(deviceId: string): string {
    return `dvltm:${deviceId}`;
  }
  static deviceStatusInterval(deviceId: string): string {
    return `atti:${deviceId}`;
  }
  // bullmq jobid
  static ruleJobId(ruleId: string): string {
    return `rule-${ruleId}`;
  }
  static ruleScheduleJobId(ruleId: string): string {
    return `rulesch-${ruleId}`;
  }
  static genRuleActionJobId(ruleId: string): string {
    return `ra-${ruleId}-${crypto.randomUUID().substring(0, 8)}`;
  }
  // use for e2e test only
  static emailSend(email: string): string {
    return `send:${email}`;
  }
  static deviceChanged(deviceId: string): string {
    return `dv:changed:${deviceId}`;
  }
}

export const RedisChannel = {
  FLUSH_TELEMETRY: 'flush-telemetry-chanel',
  USER_UPDATE_DEL: 'user-update-del',
  DEVICE_UPDATE_DEL: 'dv-update-del',
  CLEAR_LOCAL_CACHE: 'cache-clear',
} as const;

export type RedisChannel = (typeof RedisChannel)[keyof typeof RedisChannel];
