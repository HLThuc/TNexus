import { DeviceEventEvent } from '@/device-events/events/device-event.event';
import { DeviceService } from '@/devices/device.service';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DeviceEventGateway } from '../gateway/device-event.gateway';

@Injectable()
export class DeviceEventListener {
  constructor(
    private readonly deviceEventGateway: DeviceEventGateway,
    private readonly deviceService: DeviceService,
  ) {}

  @OnEvent(DeviceEventEvent.EVENT)
  async onDeviceEvent(event: DeviceEventEvent) {
    const deviceEvent = event.data;
    const ownsers = await this.deviceService.getDeviceOwners(deviceEvent.deviceId);
    this.deviceEventGateway.broadcast(deviceEvent, ownsers);
  }
}
