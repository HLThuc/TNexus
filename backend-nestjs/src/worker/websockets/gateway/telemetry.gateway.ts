import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { TelemetryActionData } from '@/shared/data/common.data';
import { Injectable } from '@nestjs/common';
import { BaseWebsocketGateway } from '../abstracts/websocket.gateway';
import type { WebsocketClient, WsChannels, WsSubscribePayload } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';

@Injectable()
export class TelemetryGateway extends BaseWebsocketGateway {
  readonly channel: WsChannels = 'TELEMETRY';
  constructor(
    readonly deviceService: DeviceService,
    readonly websocketService: WebsocketService,
    readonly redisService: RedisService,
  ) {
    super(websocketService, redisService);
  }

  canSubscribe(_client: WebsocketClient, _payload: WsSubscribePayload): boolean {
    return true;
  }

  broadcast(payload: TelemetryActionData, topics: string[]): void {
    const { deviceId, action, data, timestamp } = payload;
    const message = JSON.stringify({
      event: `${this.channel}:${action}`,
      deviceId,
      data,
      timestamp,
    });
    this.publish(topics, message);
  }
}
