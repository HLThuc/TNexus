import { MetricDataType } from '@/shared/data/common.data';
import { TelemetryHistorySingleData } from '../dto/telemetry.dto';

export type TelemetryQueueData = {
  timestamp: Date;
  deviceId: string;
  data: MetricDataType;
};

export type TelemetryCacheData = Record<string, TelemetryHistorySingleData>;
