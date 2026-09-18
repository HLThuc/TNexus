import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateDeviceDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example: 'Device1',
  })
  name!: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  @ApiProperty({
    example: '1',
  })
  userId!: string;
}

export class UpdateDeviceDto extends PartialType(CreateDeviceDto) {}

export class GetDevicePagiDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Type(() => String)
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Max(50)
  limit?: number = 10;
}
