import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import type { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { DeleteTelemetryDto, GetTelemetryDto } from '@/telemetry/dto/telemetry.dto';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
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

export class GetAttributeDto extends GetTelemetryDto {
  @IsNotEmpty()
  @IsEnum(AttributeScopeEnum)
  @Type(() => String)
  scope!: AttributeScopeEnum;
}

export class DeleteAttributeDto extends DeleteTelemetryDto {
  @IsNotEmpty()
  @IsEnum(AttributeScopeEnum)
  @Type(() => String)
  scope!: AttributeScopeEnum;
}
