import { GetDeviceEventDto } from '../dto/device-event.dto';

export enum DeviceEventTypeEnum {
  DEVICE_ONLINE = 'DEVICE_ONLINE',
  DEVICE_OFFLINE = 'DEVICE_OFFLINE',
  RULE_TRIGGERED = 'RULE_TRIGGERED',
  ALARM_RAISED = 'ALARM_RAISED',
}

export enum DeviceEventStatusEnum {
  ACTIVE = 'ACTIVE',
  CLEARED = 'CLEARED',
}

export type GetDeviceEvent = InstanceType<typeof GetDeviceEventDto>;
