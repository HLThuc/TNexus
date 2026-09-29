import { DeviceEventEvent } from '@/device-events/events/device-event.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DeviceEventGateway } from '../gateway/device-event.gateway';

@Injectable()
export class DeviceEventListener {
  constructor(private readonly deviceEventGateway: DeviceEventGateway) {}

  @OnEvent(DeviceEventEvent.EVENT)
  onDeviceEvent(event: DeviceEventEvent) {
    const deviceEvent = event.data;
    this.deviceEventGateway.broadcast(deviceEvent);
  }
}
