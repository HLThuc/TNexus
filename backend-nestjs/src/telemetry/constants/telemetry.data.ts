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

export type DeviceLatestMetricRawType = {
  timestamp: Date;
  device_id: string;
  metric_name: string;
  val_int: number | null;
  val_double: number | null;
  val_string: string | null;
  val_boolean: boolean | null;
  val_json: Record<string, any> | null;
  deleted_at: Date | null;
  last_deleted_at: Date | null;
};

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
