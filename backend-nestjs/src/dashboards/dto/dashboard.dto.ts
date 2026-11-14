import type { MetricDataType } from '@/shared/data/common.data';
import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { DashboardButtonEnum, DashboardTargetScope, DashboardTargetWithoutRpcScope } from '../constants/dashboard.data';

class LayoutDto {
  @IsNumber()
  @Min(0)
  x!: number;

  @IsNumber()
  @Min(0)
  y!: number;

  @IsNumber()
  @Min(1)
  width!: number;

  @IsNumber()
  @Min(1)
  height!: number;
}

class WidgetBaseTarget {
  @IsNotEmpty()
  @IsString()
  @MaxLength(19)
  deviceId!: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  metricName!: string;
}

class ToggleButtonTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetWithoutRpcScope)
  scope!: DashboardTargetWithoutRpcScope;

  @IsSafeObject(4)
  onValue!: MetricDataType;

  @IsSafeObject(4)
  offValue!: MetricDataType;
}

class SinglePressButtonTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetScope)
  scope!: DashboardTargetScope;

  @IsSafeObject(4)
  actionPressValue!: MetricDataType;
}

class SwitchButtonTarget extends ToggleButtonTarget {}

class SingalLedTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetWithoutRpcScope)
  scope!: DashboardTargetWithoutRpcScope;

  @IsSafeObject(4)
  ledOnValue!: MetricDataType;
}

class TextSwitchTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetWithoutRpcScope)
  scope!: DashboardTargetWithoutRpcScope;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  leftText!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  rightText!: string;

  @IsSafeObject(4)
  leftValue!: MetricDataType;

  @IsSafeObject(4)
  rightValue!: MetricDataType;
}

class ValueTableTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetWithoutRpcScope)
  scope!: DashboardTargetWithoutRpcScope;
}

class SendValueTarget extends WidgetBaseTarget {
  @IsNotEmpty()
  @IsEnum(DashboardTargetScope)
  scope!: DashboardTargetScope;

  @IsSafeObject(4)
  sendValue!: MetricDataType;
}

export class WidgetBaseDto {
  @IsNotEmpty()
  @IsEnum(DashboardButtonEnum)
  type!: DashboardButtonEnum;

  @ValidateNested()
  @Type(() => LayoutDto)
  layout!: LayoutDto;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;
}

export class ToggleButtonDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => ToggleButtonTarget)
  target!: ToggleButtonTarget;
}

export class SinglePressButtonDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => SinglePressButtonTarget)
  target!: SinglePressButtonTarget;
}

export class SwitchButtonDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => SwitchButtonTarget)
  target!: SwitchButtonTarget;
}

export class SignalLedDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => SingalLedTarget)
  target!: SingalLedTarget;
}

export class TextSwitchDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => TextSwitchTarget)
  target!: TextSwitchTarget;
}

export class ValueTableDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => ValueTableTarget)
  target!: ValueTableTarget;
}

export class SendValueDto extends WidgetBaseDto {
  @ValidateNested()
  @Type(() => SendValueTarget)
  target!: SendValueTarget;
}

export type WidgetUnion =
  | ToggleButtonDto
  | SinglePressButtonDto
  | SwitchButtonDto
  | SignalLedDto
  | TextSwitchDto
  | ValueTableDto
  | SendValueDto;

export class CreateDashboardDto {
  @IsOptional()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  userId?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(150)
  name!: string;

  @IsBoolean()
  isCustom!: boolean;

  @IsBoolean()
  isDefault!: boolean;

  @IsOptional()
  @ValidateIf((o: CreateDashboardDto) => o.isCustom === false)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => WidgetBaseDto, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'type',
      subTypes: [
        { value: ToggleButtonDto, name: DashboardButtonEnum.TOGGLE_BUTTON },
        { value: SinglePressButtonDto, name: DashboardButtonEnum.SINGLE_PRESS_BUTTON },
        { value: SwitchButtonDto, name: DashboardButtonEnum.SWITCH_BUTTON },
        { value: SignalLedDto, name: DashboardButtonEnum.SIGNAL_LED },
        { value: TextSwitchDto, name: DashboardButtonEnum.TEXT_SWITCH },
        { value: ValueTableDto, name: DashboardButtonEnum.VALUE_TABLE },
        { value: SendValueDto, name: DashboardButtonEnum.SEND_VALUE },
      ],
    },
  })
  presetConfig?: WidgetUnion[] | null;

  @IsOptional()
  @ValidateIf((o: CreateDashboardDto) => o.isCustom === true)
  @IsString()
  @MaxLength(1024 * 1024, { message: 'customHtml cannot exceed 1MB' })
  customHtml?: string | null;
}

export class UpdateDashboardDto {
  @IsOptional()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isCustom?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @ValidateIf((o: CreateDashboardDto) => o.isCustom === false)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => WidgetBaseDto, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'type',
      subTypes: [
        { value: ToggleButtonDto, name: DashboardButtonEnum.TOGGLE_BUTTON },
        { value: SinglePressButtonDto, name: DashboardButtonEnum.SINGLE_PRESS_BUTTON },
        { value: SwitchButtonDto, name: DashboardButtonEnum.SWITCH_BUTTON },
        { value: SignalLedDto, name: DashboardButtonEnum.SIGNAL_LED },
        { value: TextSwitchDto, name: DashboardButtonEnum.TEXT_SWITCH },
        { value: ValueTableDto, name: DashboardButtonEnum.VALUE_TABLE },
        { value: SendValueDto, name: DashboardButtonEnum.SEND_VALUE },
      ],
    },
  })
  presetConfig?: WidgetUnion[] | null;

  @IsOptional()
  @ValidateIf((o: CreateDashboardDto) => o.isCustom === true)
  @IsString()
  @MaxLength(1024 * 1024, { message: 'customHtml cannot exceed 1MB' })
  customHtml?: string | null;
}

export class ListDashboardDto {
  @IsOptional()
  @Type(() => String)
  @IsString()
  lastId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  keyword?: string;
}
