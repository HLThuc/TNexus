import { DeviceService } from '@/devices/device.service';
import { Injectable } from '@nestjs/common';
import { WebsocketService } from '../websocket.service';
import { TelemetryGateway } from './telemetry.gateway';

@Injectable()
export class SharedAttributeGateway extends TelemetryGateway {
  readonly channel: string = 'SHARED-ATTRIBUTE';
  constructor(
    readonly deviceService: DeviceService,
    readonly websocketService: WebsocketService,
  ) {
    super(deviceService, websocketService);
  }
}
