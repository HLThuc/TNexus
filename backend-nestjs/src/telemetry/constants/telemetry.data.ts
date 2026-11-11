import { MetricDataType } from '@/shared/data/common.data';
import { saveTelemetryDto } from '../dto/telemetry.dto';

export type TelemetryQueueData = {
  timestamp: Date;
  deviceId: string;
  metricName: string;
  value: MetricDataType;
};

export type TelemetryBodyData = Record<string, MetricDataType>;

/**
 * {[metricName]: deletedAt}
 */
export type TelemetryDateType = Record<string, Date>;

/**
 * [DeviceId]: {[metricName]: deletedAt}
 */
export type TelemetryMetricObjType = Record<string, TelemetryDateType>;

export type saveTelemetryType = InstanceType<typeof saveTelemetryDto>;

export type TelemetryEntity = {
  deviceId: string;
  timestamp: number;
  metricName: string;
  value: string;
};

export type ParsedTelemetryResult = {
  total: number;
  items: TelemetryEntity[];
};

export type TelemetryHistorySingleData = {
  timestamp: number;
  value: MetricDataType;
};

export type TelemetryHistoryData = Record<string, TelemetryHistorySingleData[]>;
export type TelemetryLatestData = Record<string, TelemetryHistorySingleData>;
