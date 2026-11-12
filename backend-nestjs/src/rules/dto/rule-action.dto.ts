import type { MetricDataType } from '@/shared/data/common.data';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { Type } from 'class-transformer';
import {
  Equals,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ChannelNofityEnum, RuleActionTypeEnum, SubConditionTypeEnum } from '../constants/rule.data';

const TIME_REGEX = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;

export class SubConditionTimeRangeDto {
  @Equals(SubConditionTypeEnum.TIME_RANGE)
  type!: SubConditionTypeEnum.TIME_RANGE;

  @IsString()
  @IsNotEmpty()
  @Matches(TIME_REGEX, {
    message: 'The "from" field must be in HH:mm format (e.g., 09:30).',
  })
  from!: string; // eg '10:00'

  @IsString()
  @IsNotEmpty()
  @Matches(TIME_REGEX, {
    message: 'The "to" field must be in HH:mm format (e.g., 20:30).',
  })
  to!: string; // eg '11:00'

  @IsNumber()
  tzOffset!: number; // the difference in minutes between Universal Coordinated Time (UTC) and the time on the local computer.
}

export class SubConditionThresholdDto {
  @Equals(SubConditionTypeEnum.THRESHOLD)
  type!: SubConditionTypeEnum.THRESHOLD;

  @IsString()
  @IsNotEmpty()
  @MaxLength(19)
  @Matches(/^\d+$/)
  deviceId!: string;

  @IsString()
  @IsNotEmpty()
  metricName!: string;

  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsEnum(CompareOperatorEnum)
  operator!: CompareOperatorEnum;

  @IsNotEmpty()
  @IsSafeObject(4)
  value!: MetricDataType;
}

export abstract class SubConditionBaseDto {
  type!: string;
}

export class RuleActionBaseDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => SubConditionBaseDto, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'type',
      subTypes: [
        {
          value: SubConditionTimeRangeDto,
          name: SubConditionTypeEnum.TIME_RANGE,
        },
        {
          value: SubConditionThresholdDto,
          name: SubConditionTypeEnum.THRESHOLD,
        },
      ],
    },
  })
  subCondition!: SubConditionTimeRangeDto | SubConditionThresholdDto | null;

  @Min(0)
  @Max(8)
  @IsInt()
  executionOrder!: number;
}

export type SubConditionType = SubConditionTimeRangeDto | SubConditionThresholdDto | null;

export class RuleActionNoneDto extends RuleActionBaseDto {
  @Equals(RuleActionTypeEnum.NONE)
  actionType!: RuleActionTypeEnum.NONE;

  @IsOptional()
  actionConfig!: null;
}

export class SetDataConfigDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(19)
  @Matches(/^\d+$/)
  deviceId!: string;

  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  metricName!: string;

  @IsNotEmpty()
  @IsSafeObject(4)
  value!: Record<string, any>;
}

export class RuleActionSetDataDto extends RuleActionBaseDto {
  @Equals(RuleActionTypeEnum.SET_DATA)
  actionType!: RuleActionTypeEnum.SET_DATA;

  @ValidateNested()
  @Type(() => SetDataConfigDto)
  @IsOptional()
  actionConfig!: SetDataConfigDto;
}

export class DelayConfigDto {
  @IsNumber()
  @Min(1)
  @Max(86400)
  delayTime!: number; // second
}

export class RuleActionDelayDto extends RuleActionBaseDto {
  @Equals(RuleActionTypeEnum.DELAY)
  actionType!: RuleActionTypeEnum.DELAY;

  @ValidateNested()
  @Type(() => DelayConfigDto)
  @IsOptional()
  actionConfig!: DelayConfigDto;
}

export class NotifyConfigDto {
  @IsEnum(ChannelNofityEnum)
  channel!: ChannelNofityEnum;

  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(254)
  target!: string;

  @IsString()
  @IsNotEmpty()
  content!: string;
}

export class RuleActionNotifyDto extends RuleActionBaseDto {
  @Equals(RuleActionTypeEnum.NOTIFICATION)
  actionType!: RuleActionTypeEnum.NOTIFICATION;

  @ValidateNested()
  @Type(() => NotifyConfigDto)
  @IsOptional()
  actionConfig!: NotifyConfigDto;
}

export type RuleActionDto = RuleActionNoneDto | RuleActionSetDataDto | RuleActionDelayDto | RuleActionNotifyDto;

// ==================== EXAMPLES FOR API DOCUMENTATION ====================
