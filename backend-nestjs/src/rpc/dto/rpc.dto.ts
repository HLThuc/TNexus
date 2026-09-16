import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import type { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmptyObject, IsObject } from 'class-validator';

export class rpcRequestDto {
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
