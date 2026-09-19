import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import type { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNotEmptyObject, IsNumber, IsObject, IsOptional, Max, Min } from 'class-validator';
import { RpcTypeEnum } from '../constants/rpc.data';

export class rpcRequestDto {
  @IsEnum(RpcTypeEnum)
  @ApiProperty({
    example: RpcTypeEnum.TWOWAY,
  })
  type!: RpcTypeEnum;

  /**
   * unit: second
   */
  @IsNumber()
  @Min(0)
  @Max(86400)
  @ApiProperty({
    example: 5,
  })
  timeout!: number;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({
    example: false,
  })
  persistent?: boolean;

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
