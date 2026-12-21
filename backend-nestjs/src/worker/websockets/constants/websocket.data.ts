import { JwtPayload } from '@/auth/constants/auth.data';
import { Event } from '@/events/entities/event.entity';
import { TelemetryActionData } from '@/shared/data/common.data';
import WebSocket from 'ws';
import { RedisWebsocketDto } from './websocket.dto';

export interface WebsocketClient extends WebSocket {
  isAlive?: boolean;
  authTimer?: NodeJS.Timeout;
  verified?: boolean;
  userId?: string;
}

export type WsRefreshPayload = {
  refreshJwt?: string;
};

export type WsSubscribePayload = {
  jwt?: string;
  parsedJwt?: JwtPayload;
  channel?: string;
};

export type wsUnsubscribePayload = {
  channel?: string;
};

export interface BaseWsBoardcastBody {
  id: string;
}

export type WsChannels = 'CLIENT-ATTRIBUTE' | 'EVENT' | 'SERVER-ATTRIBUTE' | 'SHARED-ATTRIBUTE' | 'TELEMETRY';

export type RedisWebsocketData = InstanceType<typeof RedisWebsocketDto>;

export type WebsocketPayload = {
  topics: string[];
  payload: TelemetryActionData | Event;
};
