import { IsArray, IsString } from 'class-validator';

export class MqttGetAttributeDto {
  @IsArray()
  @IsString({ each: true })
  keys!: string[];
}
