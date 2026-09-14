import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import WebSocket from 'ws';

export interface WebsocketClient extends WebSocket {
  isAlive?: boolean;
  authTimer?: NodeJS.Timeout;
}

export type WsSubscribePayload = {
  deviceId?: string;
  jwt?: string;
  scope?: TelemetryScopeEnum;
};

export type wsUnsubscribePayload = {
  deviceId?: string;
  scope?: TelemetryScopeEnum;
};
