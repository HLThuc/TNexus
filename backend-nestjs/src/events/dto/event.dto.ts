import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { EventFilterEnum } from '../constants/event.data';

export class EventFilterDto {
  @IsOptional()
  @Type(() => String)
  @IsEnum(EventFilterEnum)
  filter?: EventFilterEnum;
}

export class GetEventDto extends EventFilterDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(30)
  limit?: number;

  @IsOptional()
  @Type(() => String)
  @IsString()
  lastId?: string;
}

export class UptoIdDto {
  @IsNotEmpty()
  @Type(() => String)
  @IsString()
  @ApiProperty({
    example: '1',
  })
  uptoId!: string;
}
