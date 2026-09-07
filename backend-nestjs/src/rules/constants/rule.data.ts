import {
  CompareOperatorEnum,
  TelemetryScopeEnum,
} from '@/shared/data/common.enum';
import { CreateRuleDto } from '../dto/rule.dto';

export enum RuleConditionTypeEnum {
  THRESHOLD = 'THRESHOLD',
  ONCE = 'ONCE',
  SCHEDULE_DAILY = 'SCHEDULE_DAILY',
  SCHEDULE_WEEKLY = 'SCHEDULE_WEEKLY',
  SCHEDULE_MOONTHLY = 'SCHEDULE_MOONTHLY',
}

export enum RuleActionTypeEnum {
  SET_DATA = 'SET_DATA',
  DELAY = 'DELAY',
  NOTIFICATION = 'NOTIFICATION',
  NONE = 'NONE',
}

export enum ChannelNofityEnum {
  EMAIL = 'EMAIL',
}

export enum SubConditionTypeEnum {
  TIME_RANGE = 'TIME_RANGE',
  THRESHOLD = 'THRESHOLD',
}

export type WeekDay =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

export type RuleType = InstanceType<typeof CreateRuleDto>;

export type QueuedRuleThreshold = {
  deviceId: string;
  scope: TelemetryScopeEnum;
  metricName: string;
  operator: CompareOperatorEnum;
  value: string | number;
  ruleId: string;
  maxInterval: number;
  lastRun: Date | null;
};

export type QueuedRule = {
  ruleId: string;
  lastRun: Date | null;
  totalActionNumber: number;
};

export type QueuedActionRule = {
  ruleId: string;
  executingActionOrder: number;
  totalActionNumber: number;
};
