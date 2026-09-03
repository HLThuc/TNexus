import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";

export enum RuleTypeEnum {
    THRESHOLD = 'THRESHOLD',
    SCHEDULE = 'SCHEDULE',
}

export enum ScheduleRepeatType {
    DAILY = 'DAILY',
    WEEKLY = 'WEEKLY',
    MOONTHLY = 'MOONTHLY',
}

export enum RuleActionTypeEnum {
    SET_DATA = 'SET_DATA',
    DELAY = 'DELAY',
    NOTIFICATION = 'NOTIFICATION',
    NONE = 'NONE',
}

export enum RuleScheduleConditionType {
    ONCE = 'ONCE',
    REPEAT = 'REPEAT',
}

export enum ChannelNofityEnum {
    EMAIL = 'EMAIL',
}

export enum SubConditionTypeEnum {
    TIME_RANGE = 'TIME_RANGE',
    THRESHOLD = 'THRESHOLD',
}

export type WeekDay = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

class RuleBase {
    deviceId!: string;
    name!: string;
    is_active!: boolean;
    createdAt!: Date;
    updatedAt!: Date;
}

export class RuleThreshold extends RuleBase {
    type!: RuleTypeEnum.THRESHOLD;
    condition!: {
        metricName: string,
        scope: TelemetryScopeEnum,
        operator: CompareOperatorEnum,
        value: number,
    };
}

export class RuleSchedle extends RuleBase {
    type!: RuleTypeEnum.SCHEDULE;
}

export class RuleScheduleOnce extends RuleSchedle {
    condition!: {
        repeat: RuleScheduleConditionType.ONCE,
        time: Date,
    };
}

export class RuleScheduleDaily extends RuleSchedle {
    condition!: {
        repeat: RuleScheduleConditionType.REPEAT,
        type: ScheduleRepeatType.DAILY,
    };
}

export class RuleScheduleWeekly extends RuleSchedle {
    condition!: {
        repeat: RuleScheduleConditionType.REPEAT,
        type: ScheduleRepeatType.WEEKLY,
        days: WeekDay[],
    };
}

export class RuleScheduleMonthly extends RuleSchedle {
    condition!: {
        repeat: RuleScheduleConditionType.REPEAT,
        type: ScheduleRepeatType.MOONTHLY,
        days: number[],
    };
}

export type RuleScheduleType = RuleScheduleOnce | RuleScheduleDaily | RuleScheduleWeekly | RuleScheduleMonthly;

// ===================================== Sub Condtion =====================================

export class SubConditionTimeRange {
    type!: SubConditionTypeEnum.TIME_RANGE;
    from!: string; // eg '10:00'
    to!: string; // eg '11:00'
}

export class SubConditionThreshold {
    type!: SubConditionTypeEnum.THRESHOLD;
    metricName!: string;
    scope!: TelemetryScopeEnum;
    operator!: CompareOperatorEnum;
    value!: number;
}

class RuleActionBase {
    subCondition!: SubConditionTimeRange | SubConditionThreshold | null;
    execution_order!: number;
}

export class RuleActionNone extends RuleActionBase {
    actionType!: RuleActionTypeEnum.NONE;
    actionConfig!: null;
}

export class RuleActionSetData extends RuleActionBase {
    actionType!: RuleActionTypeEnum.SET_DATA;
    actionConfig!: {
        scope: TelemetryScopeEnum,
        data: Record<string, any>
    };
}

export class RuleActionDelay extends RuleActionBase {
    actionType!: RuleActionTypeEnum.DELAY;
    actionConfig!: {
        delay_time: number, // milisecond
    };
}

export class RuleActionNotify extends RuleActionBase {
    actionType!: RuleActionTypeEnum.NOTIFICATION;
    actionConfig!: {
        channel: ChannelNofityEnum,
        target: string, // email if ChannelNofityEnum.EMAIL (and email is unique option until now)
        content: string,
    };
}

export type RuleAction = RuleActionNone | RuleActionSetData | RuleActionDelay | RuleActionNotify;
