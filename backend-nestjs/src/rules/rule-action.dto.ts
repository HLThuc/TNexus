// -------------------------------------------------------------

import { CompareOperatorEnum, TelemetryScopeEnum } from "@/shared/data/common.enum";
import { Type } from "class-transformer";
import { IsEnum, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, ValidateNested } from "class-validator";
import { ChannelNofityEnum, RuleActionTypeEnum } from "./rule.data";

export class SubConditionTimeRangeDto {
  @IsString()
  @IsNotEmpty()
  type!: 'TIME_RANGE';

  @IsString()
  @IsNotEmpty()
  from!: string; // eg '10:00'

  @IsString()
  @IsNotEmpty()
  to!: string; // eg '11:00'
}

export class SubConditionThresholdDto {
  @IsString()
  @IsNotEmpty()
  type!: 'THRESHOLD';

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

export class RuleActionBaseDto {
  @IsString()
  @IsNotEmpty()
  ruleId!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => Object, {
    discriminator: {
      property: 'type',
      subTypes: [
        { value: SubConditionTimeRangeDto, name: 'TIME_RANGE' },
        { value: SubConditionThresholdDto, name: 'THRESHOLD' },
      ],
    },
  })
  subCondition!: SubConditionTimeRangeDto | SubConditionThresholdDto | null;

  @IsNumber()
  execution_order!: number;
}

export class RuleActionNoneDto extends RuleActionBaseDto {
  @IsEnum(RuleActionTypeEnum)
  actionType!: RuleActionTypeEnum.NONE;

  @IsOptional()
  actionConfig!: null;
}

export class SetDataConfigDto {
  @IsEnum(TelemetryScopeEnum)
  scope!: TelemetryScopeEnum;

  @IsObject()
  data!: Record<string, any>;
}

export class RuleActionSetDataDto extends RuleActionBaseDto {
  @IsEnum(RuleActionTypeEnum)
  actionType!: RuleActionTypeEnum.SET_DATA;

  @ValidateNested()
  @Type(() => SetDataConfigDto)
  actionConfig!: SetDataConfigDto;
}

export class DelayConfigDto {
  @IsNumber()
  delay_time!: number; // milisecond
}

export class RuleActionDelayDto extends RuleActionBaseDto {
  @IsEnum(RuleActionTypeEnum)
  actionType!: RuleActionTypeEnum.DELAY;

  @ValidateNested()
  @Type(() => DelayConfigDto)
  actionConfig!: DelayConfigDto;
}

export class NotifyConfigDto {
  @IsEnum(ChannelNofityEnum)
  channel!: ChannelNofityEnum;

  @IsString()
  @IsNotEmpty()
  target!: string;
}

export class RuleActionNotifyDto extends RuleActionBaseDto {
  @IsEnum(RuleActionTypeEnum)
  actionType!: RuleActionTypeEnum.NOTIFICATION;

  @ValidateNested()
  @Type(() => NotifyConfigDto)
  actionConfig!: NotifyConfigDto;
}

export type RuleActionDto = 
  | RuleActionNoneDto 
  | RuleActionSetDataDto 
  | RuleActionDelayDto 
  | RuleActionNotifyDto;
