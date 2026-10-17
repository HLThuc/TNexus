import { DeviceEventEvent } from '@/device-events/events/device-event.event';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { publishWebsocketMessage } from '@/shared/utils/websocket.ultil';
import { RedisWebsocketDto } from '@/worker/websockets/constants/websocket.dto';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class DeviceEventListener {
  constructor(
    private readonly deviceService: DeviceService,
    private readonly redisService: RedisService,
  ) {}

  @OnEvent(DeviceEventEvent.EVENT)
  async onDeviceEvent(event: DeviceEventEvent) {
    const deviceEvent = event.data;
    const owners = await this.deviceService.getDeviceOwners(deviceEvent.deviceId);
    const wsMessage: RedisWebsocketDto = {
      topics: owners,
      payload: JSON.stringify(deviceEvent),
    };
    await publishWebsocketMessage(this.redisService, 'DEVICE-EVENT', wsMessage);
  }
}
