import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { Injectable } from '@nestjs/common';
import { WsChannels } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';
import { TelemetryGateway } from './telemetry.gateway';

@Injectable()
export class ServerAttributeGateway extends TelemetryGateway {
  readonly channel: WsChannels = 'SERVER-ATTRIBUTE';
  constructor(
    readonly deviceService: DeviceService,
    readonly websocketService: WebsocketService,
    readonly redisService: RedisService,
  ) {
    super(deviceService, websocketService, redisService);
  }
}
