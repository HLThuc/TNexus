import { DeviceEvent } from '../entities/device-event.entity';

export class DeviceEventEvent {
  constructor(public readonly data: DeviceEvent) {}

  static readonly EVENT = 'device-event';
}
