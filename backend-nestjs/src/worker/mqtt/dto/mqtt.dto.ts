import { MqttDeviceAction } from '@/mqtt/constants/mqtt.data';
import { IsArray, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID } from 'class-validator';

export class MqttGetAttributeDto {
  @IsArray()
  @IsString({ each: true })
  keys!: string[];
}

export class MqttAuthDto {
  @IsUUID()
  clientid!: string;

  @IsOptional()
  @IsString()
  password!: string;

  @IsUUID()
  username!: string;

  @IsNumber()
  port!: number;
}

export class MqttAclDto {
  @IsNumber()
  @IsIn(Object.values(MqttDeviceAction))
  acc!: MqttDeviceAction;

  @IsUUID()
  clientid!: string;

  @IsString()
  @IsNotEmpty()
  topic!: string;

  @IsUUID()
  username!: string;
}

export class MqttClientStatusDto {
  @IsUUID()
  clientid!: string;

  @IsUUID()
  username!: string;
}
