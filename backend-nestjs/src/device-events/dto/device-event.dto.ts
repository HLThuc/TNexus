import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class GetDeviceEventDto {
  @IsOptional()
  @Type(() => String)
  @IsString()
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(30)
  limit?: number;

  @IsOptional()
  @Type(() => String)
  @IsNumber()
  lastId?: string;
}
