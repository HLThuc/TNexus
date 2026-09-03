import { 
    IsString, 
    IsEnum, 
    IsNumber, 
    IsDate, 
    IsArray, 
    ValidateNested, 
    IsNotEmpty, 
    IsIn, 
    ArrayNotEmpty, 
    Min, 
    Max, 
    Equals
} from 'class-validator';
import { Type } from 'class-transformer';
import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";
import { RuleActionTypeEnum, RuleScheduleConditionType, RuleTypeEnum, ScheduleRepeatType, WeekDay } from './rule.data';
import { RuleActionBaseDto, RuleActionDelayDto, RuleActionDto, RuleActionNoneDto, RuleActionNotifyDto, RuleActionSetDataDto } from './rule-action.dto';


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
    @Equals(RuleScheduleConditionType.ONCE)
    repeat!: RuleScheduleConditionType.ONCE;

    @Type(() => Date)
    @IsDate()
    time!: Date;
}

class ScheduleDailyConditionDto {
    @Equals(RuleScheduleConditionType.REPEAT)
    repeat!: RuleScheduleConditionType.REPEAT;

    @Equals(ScheduleRepeatType.DAILY)
    type!: ScheduleRepeatType.DAILY;
}

class ScheduleWeeklyConditionDto {
    @Equals(RuleScheduleConditionType.REPEAT)
    repeat!: RuleScheduleConditionType.REPEAT;

    @Equals(ScheduleRepeatType.WEEKLY)
    type!: ScheduleRepeatType.WEEKLY;

    @IsArray()
    @ArrayNotEmpty()
    @IsIn(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'], { each: true })
    days!: WeekDay[];
}

class ScheduleMonthlyConditionDto {
    @Equals(RuleScheduleConditionType.REPEAT)
    repeat!: RuleScheduleConditionType.REPEAT;

    @Equals(ScheduleRepeatType.MOONTHLY)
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

    @IsNumber()
    maxInterval!: number;

    @ValidateNested()
    @Type((object) => {
        const type = (object?.object as CreateRuleDto)?.type;
        if (type === RuleTypeEnum.THRESHOLD) return ThresholdConditionDto;
        
        // Distinguish between schedule types based on the submitted data.
        const condition = (object?.object as any)?.condition;
        if (condition?.repeat === RuleScheduleConditionType.ONCE) return ScheduleOnceConditionDto;
        // condition.repeat === RuleScheduleConditionType.REPEAT
        if (condition?.type === ScheduleRepeatType.DAILY) return ScheduleDailyConditionDto;
        if (condition?.type === ScheduleRepeatType.WEEKLY) return ScheduleWeeklyConditionDto;
        if (condition?.type === ScheduleRepeatType.MOONTHLY) return ScheduleMonthlyConditionDto;
        
        return ThresholdConditionDto;
    })
    condition!: any;

    @IsArray()
    @ArrayNotEmpty()
    @ValidateNested({ each: true })
    @Type(() => RuleActionBaseDto, {
        keepDiscriminatorProperty: true,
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
