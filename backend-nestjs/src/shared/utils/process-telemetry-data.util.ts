import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { InternalServerErrorException } from '@nestjs/common';
import { ExceptionMessages } from '../data/common.constant';
import { MetricDataType } from '../data/common.data';

/**
 * get data from DeviceLatestMetric or Telemetry object
 */
export function processTelemetryRawData(rawData: DeviceLatestMetric | Telemetry): MetricDataType {
  if (rawData.valInt !== null && rawData.valInt !== undefined) return Number(rawData.valInt);
  else if (rawData.valDouble !== null && rawData.valDouble !== undefined) return rawData.valDouble;
  else if (rawData.valString !== null && rawData.valString !== undefined) return rawData.valString;
  else if (rawData.valBoolean !== null && rawData.valBoolean !== undefined) return rawData.valBoolean;
  else if (rawData.valJson !== null && rawData.valJson !== undefined) return rawData.valJson as Record<string, unknown>;
  throw new InternalServerErrorException(ExceptionMessages.INVALID_DATA_TYPE_INPUT);
}
