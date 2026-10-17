import { ArrayNotEmpty, IsArray, IsNotEmpty, IsString } from 'class-validator';

export class RedisWebsocketDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  topics!: string[];

  @IsString()
  @IsNotEmpty()
  payload!: string;
}
