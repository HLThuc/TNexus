import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateDeviceDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example: 'Device1',
  })
  name!: string;

  @IsString()
  @IsOptional()
  @ApiProperty({
    example: '1',
  })
  userId!: string;
}

export class UpdateDeviceDto extends CreateDeviceDto {}
