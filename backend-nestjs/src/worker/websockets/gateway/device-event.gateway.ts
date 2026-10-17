import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { Injectable } from '@nestjs/common';
import { BaseWebsocketGateway } from '../abstracts/websocket.gateway';
import type { WebsocketClient, WsChannels, WsSubscribePayload } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';

@Injectable()
export class DeviceEventGateway extends BaseWebsocketGateway {
  readonly channel: WsChannels = 'DEVICE-EVENT';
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

  broadcast(payload: DeviceEvent, topics: string[]): void {
    const { deviceId, message, type, detail, timestamp } = payload;
    const content = JSON.stringify({
      event: `${this.channel}:${type}`,
      deviceId,
      data: {
        message,
        detail,
      },
      timestamp,
    });
    this.publish(topics, content);
  }
}
