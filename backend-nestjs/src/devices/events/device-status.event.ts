export class DeviceStatusEvent {
  constructor(public readonly data: { deviceTokens: string[]; requestId: string }) {}

  static readonly EVENT = 'device-status';
}
