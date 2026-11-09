import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import {
  RuleActionDelayExample,
  RuleActionMultipleExample,
  RuleActionNoneExample,
  RuleActionNotifyExample1,
  RuleActionNotifyExample2,
  RuleActionSetDataExample,
} from './rule-action.example';
import { RuleConditionTypeEnum } from './rule.data';

export const CreateRuleExamples = {
  thresholdRule: {
    sumary: 'Threshold Rule Example',
    value: {
      userId: '1',
      name: 'Temperature Alert Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.THRESHOLD,
        deviceId: '1',
        metricName: 'temperature',
        scope: TelemetryScopeEnum.CLIENT,
        operator: CompareOperatorEnum.GT,
        value: 80,
      },
      ruleActions: RuleActionNotifyExample1,
    },
  },

  scheduleOnceRule: {
    sumary: 'Schedule Once Rule Example',
    value: {
      userId: '1',
      name: 'Once Report Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.ONCE,
        startTime: new Date('2026-10-15T09:00:00Z'),
      },
      ruleActions: RuleActionDelayExample,
    },
  },

  scheduleDailyRule: {
    sumary: 'Schedule Daily Rule Example',
    value: {
      userId: '1',
      name: 'Daily Maintenance Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.SCHEDULE_DAILY,
        startTime: new Date('2026-10-15T09:00:00Z'),
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      ruleActions: RuleActionSetDataExample,
    },
  },

  scheduleWeeklyRule: {
    sumary: 'Schedule Weekly Rule Example',
    value: {
      userId: '1',
      name: 'Weekly Report Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
        startTime: new Date('2026-10-15T09:00:00Z'),
        days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      ruleActions: RuleActionNoneExample,
    },
  },

  scheduleMonthlyRule: {
    sumary: 'Schedule Monthly Rule Example',
    value: {
      userId: '1',
      name: 'Monthly Data Backup Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
        startTime: new Date('2026-10-15T09:00:00Z'),
        days: [1, 15, 30],
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      ruleActions: RuleActionNotifyExample2,
    },
  },

  multiActionRule: {
    sumary: 'Multi-Action Rule Example',
    value: {
      userId: '1',
      name: 'Multi-Step Alert Rule',
      minInterval: 5,
      isActive: true,
      condition: {
        type: RuleConditionTypeEnum.THRESHOLD,
        deviceId: '1',
        metricName: 'cpu_usage',
        scope: TelemetryScopeEnum.TELEMETRY,
        operator: CompareOperatorEnum.GT,
        value: 90,
      },
      ruleActions: RuleActionMultipleExample,
    },
  },
};

export const UpdateRuleExamples = CreateRuleExamples;
