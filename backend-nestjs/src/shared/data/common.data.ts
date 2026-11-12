import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { WsChannels } from '@/worker/websockets/constants/websocket.data';
import { TelemetryScopeEnum } from './common.enum';

export type MetricDataType = Record<string, any> | number | boolean | string | null;
export type Jsonb = Record<string, unknown> | number | boolean | string;
export type TelemetryUpdateAction = 'UPDATE' | 'DELETE';
export type TelemetryActionData = {
  deviceId: string;
  scope: TelemetryScopeEnum | AttributeScopeEnum;
  action: TelemetryUpdateAction;
  data: TelemetryBodyData | string[];
  timestamp: number;
};

export const AttributeScopeToWsChanel: Record<AttributeScopeEnum, WsChannels> = {
  [AttributeScopeEnum.CLIENT]: 'CLIENT-ATTRIBUTE',
  [AttributeScopeEnum.SERVER]: 'SERVER-ATTRIBUTE',
  [AttributeScopeEnum.SHARED]: 'SHARED-ATTRIBUTE',
};
