import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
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
}
