import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";
import { ChannelNofityEnum, RuleActionTypeEnum, RuleScheduleConditionType, RuleTypeEnum, ScheduleRepeatType, SubConditionTypeEnum } from "./rule.data";
import { RuleActionDelayExample, RuleActionMultipleExample, RuleActionNoneExample, RuleActionNotifyExample1, RuleActionNotifyExample2, RuleActionSetDataExample } from "./rule-action.example";

export const CreateRuleExamples = {
    thresholdRule: {
        sumary: 'Threshold Rule Example',
        value: {
            deviceId: '1',
            name: 'Temperature Alert Rule',
            type: RuleTypeEnum.THRESHOLD,
            maxInterval: 200_000,
            condition: {
                metricName: 'temperature',
                scope: TelemetryScopeEnum.CLIENT,
                operator: CompareOperatorEnum.GT,
                value: 80,
            },
            actions: RuleActionNotifyExample1,
        },
    },

    scheduleOnceRule: {
        sumary: 'Schedule Once Rule Example',
        value: {
            deviceId: 'device_456',
            name: 'Daily Report Rule',
            type: RuleTypeEnum.SCHEDULE,
            maxInterval: 200_000,
            condition: {
                repeat: RuleScheduleConditionType.ONCE,
                time: new Date('2023-10-15T09:00:00Z'),
            },
            actions: RuleActionDelayExample,
        },
    },

    scheduleDailyRule: {
        sumary: 'Schedule Daily Rule Example',
        value: {
            deviceId: 'device_789',
            name: 'Weekly Maintenance Rule',
            type: RuleTypeEnum.SCHEDULE,
            maxInterval: 200_000,
            condition: {
                repeat: RuleScheduleConditionType.REPEAT,
                type: 'DAILY',
            },
            actions: RuleActionSetDataExample,
        },
    },

    scheduleWeeklyRule: {
        sumary: 'Schedule Weekly Rule Example',
        value: {
            deviceId: 'device_101',
            name: 'Weekly Report Rule',
            type: RuleTypeEnum.SCHEDULE,
            maxInterval: 200_000,
            condition: {
                repeat: RuleScheduleConditionType.REPEAT,
                type: ScheduleRepeatType.WEEKLY,
                days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
            },
            actions: RuleActionNoneExample,
        },
    },

    scheduleMonthlyRule: {
        sumary: 'Schedule Monthly Rule Example',
        value: {
            deviceId: 'device_202',
            name: 'Monthly Data Backup Rule',
            type: RuleTypeEnum.SCHEDULE,
            maxInterval: 200_000,
            condition: {
                repeat: RuleScheduleConditionType.REPEAT,
                type: ScheduleRepeatType.MOONTHLY,
                days: [1, 15, 30],
            },
            actions: RuleActionNotifyExample2,
        },
    },

    multiActionRule: {
        sumary: 'Multi-Action Rule Example',
        value: {
            deviceId: 'device_303',
            name: 'Multi-Step Alert Rule',
            type: RuleTypeEnum.THRESHOLD,
            maxInterval: 200_000,
            condition: {
                metricName: 'cpu_usage',
                scope: TelemetryScopeEnum.TELEMETRY,
                operator: CompareOperatorEnum.GT,
                value: 90,
            },
            actions: RuleActionMultipleExample,
        },
    },
};
