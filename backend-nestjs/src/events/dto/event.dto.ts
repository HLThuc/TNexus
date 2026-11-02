import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class GetEventDto {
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
