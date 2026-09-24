import { MetricDataType } from '@/shared/data/common.data';
import { OrderByEnum } from '@/shared/data/common.enum';
import { IsSafeObject } from '@/shared/decorators/is-safe-object.decorator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNotEmptyObject,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
} from 'class-validator';
import type { TelemetryBodyData } from '../constants/telemetry.data';

export class saveTelemetryDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example: '1',
  })
  deviceId!: string;

  @IsObject({ message: 'Body must be a JSON object' })
  @IsNotEmptyObject(
    {},
    {
      message: 'JSON body cannot be empty, must have at least 1 key and value',
    },
  )
  @ApiProperty({
    example: { temperature: 27 },
    description: 'saving data',
  })
  @IsSafeObject()
  data!: TelemetryBodyData;
}

export class GetTelemetryDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }: { value: unknown }) => {
    // Case 1 & 2: Multiple queries (?key=1&key=2 or ?key=1,2&key=3)
    // Express parses into Array, keep as is without splitting by comma
    if (Array.isArray(value)) {
      return value as string[];
    }

    // Case 3: Single query (?key=1,2 or ?key=1)
    // Express parses into String
    if (typeof value === 'string') {
      if (value.includes(',')) {
        // ?key=1,2 -> Split into ["1", "2"]
        return value.split(',').map((v) => v.trim());
      }
      // ?key=1 -> Wrap into ["1"]
      return [value];
    }

    return value;
  })
  metricName?: string[];
}

export class GetTelemetryHistoryDto extends GetTelemetryDto {
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Max(9999999999999)
  startTs!: number;

  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Max(9999999999999)
  endTs!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Max(200)
  limit?: number;

  @IsOptional()
  @IsEnum(OrderByEnum, {
    message: `the order must be one of the following values: ${Object.values(OrderByEnum).join(', ')}`,
  })
  @Type(() => String)
  orderBy?: OrderByEnum;
}

export class DeleteTelemetryDto {
  @IsArray()
  @IsNotEmpty()
  @IsString({ each: true })
  @Transform(({ value }: { value: unknown }) => {
    // Case 1 & 2: Multiple queries (?key=1&key=2 or ?key=1,2&key=3)
    // Express parses into Array, keep as is without splitting by comma
    if (Array.isArray(value)) {
      return value as string[];
    }

    // Case 3: Single query (?key=1,2 or ?key=1)
    // Express parses into String
    if (typeof value === 'string') {
      if (value.includes(',')) {
        // ?key=1,2 -> Split into ["1", "2"]
        return value.split(',').map((v) => v.trim());
      }
      // ?key=1 -> Wrap into ["1"]
      return [value];
    }

    return value;
  })
  metricName!: string[];
}

export type TelemetryHistorySingleData = {
  timestamp: number;
  value: MetricDataType;
};

export type TelemetryCachedSinglelData = TelemetryHistorySingleData & {
  metricName: string;
};

export type TelemetryHistoryData = Record<string, TelemetryHistorySingleData[]>;
export type TelemetryLatestData = Record<string, TelemetryHistorySingleData>;

export type TelemetryCachedData = Record<string, TelemetryCachedSinglelData>;
