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

  async canSubscribe(_client: WebsocketClient, payload: WsSubscribePayload): Promise<boolean> {
    const { channel, jwt, parsedJwt, topic: deviceId } = payload;
    if (!channel || !jwt || !parsedJwt || !deviceId) return false;
    try {
      await this.deviceService.validateDeviceOwnership(deviceId, parsedJwt);
      return true;
    } catch {
      return false;
    }
  }

  broadcast(payload: DeviceEvent): void {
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
    this.publish(deviceId, content);
  }
}
