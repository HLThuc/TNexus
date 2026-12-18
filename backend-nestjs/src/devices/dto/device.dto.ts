import { UserRoleEnum } from '@/users/constants/user.data';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DeviceStatusEnum } from '../constants/device.data';

export class CreateDeviceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @ApiProperty({
    example: 'Device1',
  })
  name!: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  @MaxLength(19)
  @Matches(/^\d+$/)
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
  @MaxLength(19)
  @Type(() => String)
  @Matches(/^\d+$/)
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Max(200)
  limit?: number = 10;
}

export class DeviceDataDto {
  @IsNotEmpty()
  @IsString()
  id!: string;

  @IsNotEmpty()
  @IsString()
  userId!: string;

  @IsNotEmpty()
  @IsString()
  name!: string;

  @IsNotEmpty()
  @IsString()
  token!: string;

  @IsNotEmpty()
  @IsString()
  status!: DeviceStatusEnum;

  @IsOptional()
  @IsString()
  userParentId?: string | null;

  @IsOptional()
  @IsEnum(UserRoleEnum)
  userRole?: UserRoleEnum;

  @IsOptional()
  @IsDateString()
  lastChange?: string | null;
}
