import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";
import { RuleActionDelayExample, RuleActionMultipleExample, RuleActionNoneExample, RuleActionNotifyExample1, RuleActionNotifyExample2, RuleActionSetDataExample } from "./rule-action.example";
import { RuleConditionTypeEnum } from "./rule.data";

export const CreateRuleExamples = {
    thresholdRule: {
        sumary: 'Threshold Rule Example',
        value: {
            userId: '1',
            name: 'Temperature Alert Rule',
            maxInterval: 200_000,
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
            name: 'Daily Report Rule',
            maxInterval: 200_000,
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
            name: 'Weekly Maintenance Rule',
            maxInterval: 200_000,
            condition: {
                type: RuleConditionTypeEnum.ONCE,
                startTime: new Date('2026-10-15T09:00:00Z'),
            },
            ruleActions: RuleActionSetDataExample,
        },
    },

    scheduleWeeklyRule: {
        sumary: 'Schedule Weekly Rule Example',
        value: {
            userId: '1',
            name: 'Weekly Report Rule',
            maxInterval: 200_000,
            condition: {
                type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
                startTime: new Date('2026-10-15T09:00:00Z'),
                days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
            },
            ruleActions: RuleActionNoneExample,
        },
    },

    scheduleMonthlyRule: {
        sumary: 'Schedule Monthly Rule Example',
        value: {
            userId: '1',
            name: 'Monthly Data Backup Rule',
            maxInterval: 200_000,
            condition: {
                type: RuleConditionTypeEnum.SCHEDULE_MOONTHLY,
                startTime: new Date('2026-10-15T09:00:00Z'),
                days: [1, 15, 30],
            },
            ruleActions: RuleActionNotifyExample2,
        },
    },

    multiActionRule: {
        sumary: 'Multi-Action Rule Example',
        value: {
            userId: '1',
            name: 'Multi-Step Alert Rule',
            maxInterval: 200_000,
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

export const UpdateRuleExamples = Object.fromEntries(
    Object.entries(CreateRuleExamples).map(([key, example], index) => [
        key,
        {
            ...example,
            value: {
                id: '1',
                ...example.value,
            },
        },
    ])
);
