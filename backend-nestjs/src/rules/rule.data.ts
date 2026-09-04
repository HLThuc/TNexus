import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";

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

export type WeekDay = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';
