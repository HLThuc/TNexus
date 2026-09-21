export class DeviceStatusEvent {
  constructor(public readonly data: { deviceToken: string; requestId: string }) {}

  static readonly EVENT = 'device-status';
}
