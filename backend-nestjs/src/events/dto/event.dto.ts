import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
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

  /**
   * use for pagination
   */
  @IsOptional()
  @Type(() => String)
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  lastId?: string;
}

export class UptoIdDto {
  /**
   * used to mask all as read
   */
  @IsNotEmpty()
  @Type(() => String)
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  @ApiProperty({
    example: '1',
  })
  uptoId!: string;
}
