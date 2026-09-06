// -------------------------------------------------------------

import {
  CompareOperatorEnum,
  TelemetryScopeEnum,
} from '@/shared/data/common.enum';
import { Type } from 'class-transformer';
import {
  Equals,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import {
  ChannelNofityEnum,
  RuleActionTypeEnum,
  SubConditionTypeEnum,
} from './rule.data';

export class SubConditionTimeRangeDto {
  @Equals(SubConditionTypeEnum.TIME_RANGE)
  type!: SubConditionTypeEnum.TIME_RANGE;

  @IsString()
  @IsNotEmpty()
  from!: string; // eg '10:00'

  @IsString()
  @IsNotEmpty()
  to!: string; // eg '11:00'
}

export class SubConditionThresholdDto {
  @Equals(SubConditionTypeEnum.THRESHOLD)
  type!: SubConditionTypeEnum.THRESHOLD;

  @IsString()
  @IsNotEmpty()
  deviceId!: string;

  @IsString()
  @IsNotEmpty()
  metricName!: string;

  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsEnum(CompareOperatorEnum)
  operator!: CompareOperatorEnum;

  @IsNotEmpty()
  value!: any;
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

  @IsNumber()
  execution_order!: number;
}

export class RuleActionNoneDto extends RuleActionBaseDto {
  @Equals(RuleActionTypeEnum.NONE)
  actionType!: RuleActionTypeEnum.NONE;

  @IsOptional()
  actionConfig!: null;
}

export class SetDataConfigDto {
  @IsString()
  @IsNotEmpty()
  deviceId!: string;

  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsObject()
  data!: Record<string, any>;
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
  delay_time!: number; // milisecond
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

export type RuleActionDto =
  | RuleActionNoneDto
  | RuleActionSetDataDto
  | RuleActionDelayDto
  | RuleActionNotifyDto;

// ==================== EXAMPLES FOR API DOCUMENTATION ====================
