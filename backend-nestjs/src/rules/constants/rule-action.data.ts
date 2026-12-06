import { MetricDataType } from '@/shared/data/common.data';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { ChannelNofityEnum, RuleActionTypeEnum, SubConditionTypeEnum } from './rule.data';

export type SubConditionTimeRangeType = {
  type: SubConditionTypeEnum.TIME_RANGE;
  from: string; // eg '10:00'
  to: string; // eg '11:00'
  tzOffset: number; // the difference in minutes between Universal Coordinated Time (UTC) and the time on the local computer.
};

export type SubConditionThresholdType = {
  type: SubConditionTypeEnum.THRESHOLD;
  deviceId: string;
  metricName: string;
  scope: TelemetryScopeEnum;
  operator: CompareOperatorEnum;
  value: any;
};

export type RuleActionBaseType = {
  subCondition: SubConditionTimeRangeType | SubConditionThresholdType | null;
  executionOrder: number;
};

export type SubConditionType = SubConditionTimeRangeType | SubConditionThresholdType | null;

export type RuleActionNoneType = RuleActionBaseType & {
  actionType: RuleActionTypeEnum.NONE;
  actionConfig: null;
};

export type SetDataConfigType = {
  deviceId: string;
  scope: TelemetryScopeEnum;
  metricName: string;
  value: MetricDataType;
};

export type RuleActionSetDataType = RuleActionBaseType & {
  actionType: RuleActionTypeEnum.SET_DATA;
  actionConfig: SetDataConfigType;
};

export type DelayConfigType = {
  delayTime: number; // second
};

export type RuleActionDelayType = RuleActionBaseType & {
  actionType: RuleActionTypeEnum.DELAY;
  actionConfig: DelayConfigType;
};

export type NotifyConfigType = {
  channel: ChannelNofityEnum;
  target: string;
  content: string;
};

export type RuleActionNotifyType = RuleActionBaseType & {
  actionType: RuleActionTypeEnum.NOTIFICATION;
  actionConfig: NotifyConfigType;
};

export type RuleActionType = RuleActionNoneType | RuleActionSetDataType | RuleActionDelayType | RuleActionNotifyType;
