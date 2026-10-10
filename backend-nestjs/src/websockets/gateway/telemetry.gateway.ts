import { DeviceService } from '@/devices/device.service';
import { TelemetryActionData } from '@/shared/data/common.data';
import { Injectable } from '@nestjs/common';
import { BaseWebsocketGateway } from '../abstracts/websocket.gateway';
import type { WebsocketClient, WsSubscribePayload } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';

@Injectable()
export class TelemetryGateway extends BaseWebsocketGateway {
  readonly channel: string = 'TELEMETRY';
  constructor(
    readonly deviceService: DeviceService,
    readonly websocketService: WebsocketService,
  ) {
    super(websocketService);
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
    topics.forEach((topic) => this.publish(topic, message));
  }
}
