import { 
    IsString, 
    IsBoolean, 
    IsEnum, 
    IsNumber, 
    IsDate, 
    IsArray, 
    ValidateNested, 
    IsNotEmpty, 
    IsIn, 
    ArrayNotEmpty, 
    Min, 
    Max 
} from 'class-validator';
import { Type } from 'class-transformer';
import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";
import { RuleActionTypeEnum, RuleScheudleConditionType, RuleTypeEnum, ScheduleRepeatType, WeekDay } from './rule.data';
import { RuleActionDelayDto, RuleActionDto, RuleActionNoneDto, RuleActionNotifyDto, RuleActionSetDataDto } from './rule-action.dto';


// ==================== COMMON CONDITION DTOs ====================

class ThresholdConditionDto {
    @IsString()
    @IsNotEmpty()
    metricName!: string;

    @IsEnum(TelemetryScopeEnum)
    scope!: TelemetryScopeEnum;

    @IsEnum(CompareOperatorEnum)
    operator!: CompareOperatorEnum;

    @IsNumber()
    value!: number;
}

// ==================== SCHEDULE CONDITION DTOs ====================

class ScheduleOnceConditionDto {
    @IsEnum(RuleScheudleConditionType)
    @IsIn([RuleScheudleConditionType.ONCE])
    repeat!: RuleScheudleConditionType.ONCE;

    @Type(() => Date)
    @IsDate()
    time!: Date;
}

class ScheduleDailyConditionDto {
    @IsEnum(RuleScheudleConditionType)
    @IsIn([RuleScheudleConditionType.REPEAT])
    repeat!: RuleScheudleConditionType.REPEAT;

    @IsEnum(ScheduleRepeatType)
    @IsIn([ScheduleRepeatType.DAILY])
    type!: ScheduleRepeatType.DAILY;
}

class ScheduleWeeklyConditionDto {
    @IsEnum(RuleScheudleConditionType)
    @IsIn([RuleScheudleConditionType.REPEAT])
    repeat!: RuleScheudleConditionType.REPEAT;

    @IsEnum(ScheduleRepeatType)
    @IsIn([ScheduleRepeatType.WEEKLY])
    type!: ScheduleRepeatType.WEEKLY;

    @IsArray()
    @ArrayNotEmpty()
    @IsIn(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'], { each: true })
    days!: WeekDay[];
}

class ScheduleMonthlyConditionDto {
    @IsEnum(RuleScheudleConditionType)
    @IsIn([RuleScheudleConditionType.REPEAT])
    repeat!: RuleScheudleConditionType.REPEAT;

    @IsEnum(ScheduleRepeatType)
    @IsIn([ScheduleRepeatType.MOONTHLY])
    type!: ScheduleRepeatType.MOONTHLY;

    @IsArray()
    @ArrayNotEmpty()
    @IsNumber({}, { each: true })
    @Min(1, { each: true })
    @Max(31, { each: true })
    days!: number[];
}

// ==================== UNION DTO FOR CONTROLLER / API ====================

export class CreateRuleDto {
    @IsString()
    @IsNotEmpty()
    deviceId!: string;
    
    @IsString()
    @IsNotEmpty()
    name!: string;

    @IsEnum(RuleTypeEnum)
    type!: RuleTypeEnum;

    @ValidateNested()
    @Type((object) => {
        const type = (object?.object as CreateRuleDto)?.type;
        if (type === RuleTypeEnum.THRESHOLD) return ThresholdConditionDto;
        
        // Distinguish between schedule types based on the submitted data.
        const condition = (object?.object as any)?.condition;
        if (condition?.repeat === RuleScheudleConditionType.ONCE) return ScheduleOnceConditionDto;
        if (condition?.type === ScheduleRepeatType.DAILY) return ScheduleDailyConditionDto;
        if (condition?.type === ScheduleRepeatType.WEEKLY) return ScheduleWeeklyConditionDto;
        if (condition?.type === ScheduleRepeatType.MOONTHLY) return ScheduleMonthlyConditionDto;
        
        return ThresholdConditionDto;
    })
    condition!: any;

    @IsArray()
    @ArrayNotEmpty()
    @ValidateNested({ each: true })
    @Type(() => Object, {
        discriminator: {
            property: 'actionType', // The field is used to differentiate subclasses.
            subTypes: [
                { value: RuleActionNoneDto, name: RuleActionTypeEnum.NONE },
                { value: RuleActionSetDataDto, name: RuleActionTypeEnum.SET_DATA },
                { value: RuleActionDelayDto, name: RuleActionTypeEnum.DELAY },
                { value: RuleActionNotifyDto, name: RuleActionTypeEnum.NOTIFICATION },
            ],
        },
    })
    actions!: RuleActionDto[];
}