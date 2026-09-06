import {
  CompareOperatorEnum,
  TelemetryScopeEnum,
} from '@/shared/data/common.enum';
import {
  ChannelNofityEnum,
  RuleActionTypeEnum,
  SubConditionTypeEnum,
} from './rule.data';

export const RuleActionNotifyExample1 = [
  {
    actionType: RuleActionTypeEnum.NOTIFICATION,
    actionConfig: {
      channel: ChannelNofityEnum.EMAIL,
      target: 'admin@example.com',
      content: 'temperature has reach limit',
    },
    subCondition: {
      type: SubConditionTypeEnum.TIME_RANGE,
      from: '10:00',
      to: '23:00',
      tzOffset: 420,
    },
    executionOrder: 1,
  },
];

export const RuleActionNotifyExample2 = [
  {
    actionType: RuleActionTypeEnum.NOTIFICATION,
    actionConfig: {
      channel: ChannelNofityEnum.EMAIL,
      target: 'admin@example.com',
      content: 'temperature has reach limit',
    },
    subCondition: null,
    executionOrder: 1,
  },
];

export const RuleActionDelayExample = [
  {
    actionType: RuleActionTypeEnum.DELAY,
    actionConfig: {
      delay_time: 60_000,
    },
    subCondition: null,
    executionOrder: 1,
  },
];

export const RuleActionSetDataExample = [
  {
    actionType: RuleActionTypeEnum.SET_DATA,
    actionConfig: {
      deviceId: '1',
      scope: TelemetryScopeEnum.CLIENT,
      metricName: 'status',
      value: {
        status: 'over',
      },
    },
    subCondition: {
      type: SubConditionTypeEnum.THRESHOLD,
      deviceId: '1',
      scope: TelemetryScopeEnum.CLIENT,
      metricName: 'status',
      operator: CompareOperatorEnum.EQ,
      value: 'normal',
    },
    executionOrder: 1,
  },
];

export const RuleActionNoneExample = [
  {
    actionType: RuleActionTypeEnum.NONE,
    actionConfig: null,
    subCondition: {
      type: SubConditionTypeEnum.THRESHOLD,
      deviceId: '1',
      scope: TelemetryScopeEnum.TELEMETRY,
      metricName: 'telemetry',
      operator: CompareOperatorEnum.GTE,
      value: 50,
    },
    executionOrder: 1,
  },
];

export const RuleActionMultipleExample = [
  {
    actionType: RuleActionTypeEnum.DELAY,
    actionConfig: {
      delay_time: 60_000,
    },
    subCondition: {
      type: SubConditionTypeEnum.THRESHOLD,
      deviceId: '1',
      scope: TelemetryScopeEnum.TELEMETRY,
      metricName: 'telemetry',
      operator: CompareOperatorEnum.GTE,
      value: 50,
    },
    executionOrder: 1,
  },
  {
    actionType: RuleActionTypeEnum.NOTIFICATION,
    actionConfig: {
      channel: ChannelNofityEnum.EMAIL,
      target: 'admin@example.com',
      content: 'temperature has reach limit',
    },
    subCondition: null,
    executionOrder: 2,
  },
  {
    actionType: RuleActionTypeEnum.SET_DATA,
    subCondition: null,
    actionConfig: {
      deviceId: '1',
      scope: TelemetryScopeEnum.CLIENT,
      metricName: 'status',
      value: {
        status: 'over',
      },
    },
    executionOrder: 3,
  },
];
