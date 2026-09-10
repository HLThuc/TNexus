import { MetricDataType } from '@/shared/data/common.data';

export type TelemetryQueueData = {
  timestamp: Date;
  deviceId: string;
  metricName: string;
  value: MetricDataType;
};

export type TelemetryBodyData = Record<string, MetricDataType>;
