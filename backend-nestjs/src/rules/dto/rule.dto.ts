import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { IsFuture } from '@/shared/decorators/is-future.decorator';
import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsTimeZone,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { RuleActionTypeEnum, RuleConditionTypeEnum, WeekDay } from '../constants/rule.data';
import {
  RuleActionBaseDto,
  RuleActionDelayDto,
  RuleActionDto,
  RuleActionNoneDto,
  RuleActionNotifyDto,
  RuleActionSetDataDto,
} from './rule-action.dto';

// ==================== COMMON CONDITION DTOs ====================

export class ThresholdConditionDto {
  @Equals(RuleConditionTypeEnum.THRESHOLD)
  type!: RuleConditionTypeEnum.THRESHOLD;

  @IsString()
  @IsNotEmpty()
  @MaxLength(19)
  @Matches(/^\d+$/)
  deviceId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  metricName!: string;

  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsEnum(CompareOperatorEnum)
  operator!: CompareOperatorEnum;

  @IsSafeObject(4)
  value!: number;
}

// ==================== SCHEDULE CONDITION DTOs ====================

class ScheduleOnceConditionDto {
  @Equals(RuleConditionTypeEnum.ONCE)
  type!: RuleConditionTypeEnum.ONCE;

  @IsDateString()
  @IsFuture()
  startTime!: string;
}

class ScheduleDailyConditionDto {
  @Equals(RuleConditionTypeEnum.SCHEDULE_DAILY)
  type!: RuleConditionTypeEnum.SCHEDULE_DAILY;

  @IsDateString()
  @IsFuture()
  startTime!: string;

  @IsNotEmpty()
  @IsTimeZone()
  timeZone!: string;
}

class ScheduleWeeklyConditionDto {
  @Equals(RuleConditionTypeEnum.SCHEDULE_WEEKLY)
  type!: RuleConditionTypeEnum.SCHEDULE_WEEKLY;

  @IsDateString()
  @IsFuture()
  startTime!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsIn(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'], { each: true })
  days!: WeekDay[];

  @IsNotEmpty()
  @IsTimeZone()
  timeZone!: string;
}

class ScheduleMonthlyConditionDto {
  @Equals(RuleConditionTypeEnum.SCHEDULE_MONTHLY)
  type!: RuleConditionTypeEnum.SCHEDULE_MONTHLY;

  @IsDateString()
  @IsFuture()
  startTime!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsNumber({}, { each: true })
  @Min(1, { each: true })
  @Max(31, { each: true })
  days!: number[];

  @IsNotEmpty()
  @IsTimeZone()
  timeZone!: string;
}

export type RuleCondition =
  | ThresholdConditionDto
  | ScheduleOnceConditionDto
  | ScheduleDailyConditionDto
  | ScheduleWeeklyConditionDto
  | ScheduleMonthlyConditionDto;

export abstract class ScheduleConditionBaseDto {
  type!: RuleConditionTypeEnum;
}

// ==================== UNION DTO FOR CONTROLLER / API ====================

export class CreateRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  userId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  /**
   * @description Minimum interval between runs; events occurring within this period will be ignored; time unit: seconds.
   */
  @IsNumber()
  @Min(60)
  @Max(2_592_000) //1 month
  minInterval!: number;

  @IsBoolean()
  isActive!: boolean;

  @ValidateNested()
  @Type(() => ScheduleConditionBaseDto, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'type', // The field is used to differentiate subclasses.
      subTypes: [
        { value: ThresholdConditionDto, name: RuleConditionTypeEnum.THRESHOLD },
        { value: ScheduleOnceConditionDto, name: RuleConditionTypeEnum.ONCE },
        {
          value: ScheduleDailyConditionDto,
          name: RuleConditionTypeEnum.SCHEDULE_DAILY,
        },
        {
          value: ScheduleWeeklyConditionDto,
          name: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
        },
        {
          value: ScheduleMonthlyConditionDto,
          name: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
        },
      ],
    },
  })
  condition!: RuleCondition;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @ArrayMaxSize(20)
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
  ruleActions!: RuleActionDto[];
}

export class UpdateRuleDto extends CreateRuleDto {}

export class GetRulesByUserIdQuery {
  @IsOptional()
  @Type(() => String)
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  userId?: string;
}

export class RuleMetaDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @IsNotEmpty()
  ruleId!: string;

  @IsString()
  name!: string;
}
