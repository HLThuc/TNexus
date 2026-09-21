import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { TelemetryScopeEnum } from './common.enum';

export type MetricDataType = Record<string, unknown> | number | boolean | string;
export type Jsonb = Record<string, unknown> | number | boolean | string;
export type TelemetryUpdateAction = 'UPDATE' | 'DELETE';
export type TelemetryActionData = {
  deviceId: string;
  scope: TelemetryScopeEnum | AttributeScopeEnum;
  action: TelemetryUpdateAction;
  data: TelemetryBodyData | string[];
  timestamp: number;
};
