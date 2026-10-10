import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { DeviceService } from '@/devices/device.service';
import { Injectable } from '@nestjs/common';
import { BaseWebsocketGateway } from '../abstracts/websocket.gateway';
import type { WebsocketClient, WsSubscribePayload } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';

@Injectable()
export class DeviceEventGateway extends BaseWebsocketGateway {
  readonly channel: string = 'DEVICE-EVENT';
  constructor(
    readonly deviceService: DeviceService,
    readonly websocketService: WebsocketService,
  ) {
    super(websocketService);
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
    topics.forEach((topic) => this.publish(topic, content));
  }
}
