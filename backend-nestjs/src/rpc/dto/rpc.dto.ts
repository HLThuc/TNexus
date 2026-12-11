import type { Jsonb } from '@/shared/data/common.data';
import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class RpcRequestDto {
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

  @IsSafeObject()
  @IsNotEmpty()
  @ApiProperty({
    example: { example: 'value' },
  })
  data!: Jsonb;
}
