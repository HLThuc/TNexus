import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { DeviceIdDto } from '@/shared/dto/common.dto';
import type { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { DeleteTelemetryDto, GetTelemetryDto } from '@/telemetry/dto/telemetry.dto';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsNotEmptyObject, IsObject } from 'class-validator';
import { AttributeScopeEnum } from '../constants/attribute.data';

export class SaveAttributeDto {
  @IsObject({ message: 'Body must be a JSON object' })
  @IsNotEmptyObject(
    {},
    {
      message: 'JSON body cannot be empty, must have at least 1 key and value',
    },
  )
  @ApiProperty({
    example: { status: 'ok' },
  })
  @IsSafeObject()
  data!: TelemetryBodyData;
}

export class GetAttributeDto extends GetTelemetryDto {}

export class DeleteAttributeDto extends DeleteTelemetryDto {}
export class GetSetAttDto extends DeviceIdDto {
  @IsNotEmpty()
  @IsEnum(AttributeScopeEnum)
  scope!: AttributeScopeEnum;
}
