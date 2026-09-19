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

  broadcast(payload: TelemetryActionData): void {
    const { deviceId, action, data, timestamp } = payload;
    const message = JSON.stringify({
      event: `${this.channel}:${action}`,
      deviceId,
      data,
      timestamp,
    });
    this.publish(deviceId, message);
  }
}
