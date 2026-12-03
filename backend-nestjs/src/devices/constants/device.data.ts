import { CreateDeviceDto, DeviceDataDto } from '../dto/device.dto';

export enum DeviceStatusEnum {
  OFFLINE = 'offline',
  ONLINE = 'online',
}

export type DeviceStatusRq = {
  resolve: (isOnline: DeviceStatusRp) => void;
  reject: (reason: unknown) => void;
  timer: NodeJS.Timeout;
};

/**
 * [deviceToken/clientId]: isOnline
 */
export type DeviceStatusRp = Record<string, boolean>;

export type DeviceData = InstanceType<typeof DeviceDataDto>;
export type CreateDeviceData = InstanceType<typeof CreateDeviceDto>;
