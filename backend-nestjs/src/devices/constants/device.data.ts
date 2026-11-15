import { SafeUser } from '@/auth/dto/auth.dto';
import { DeviceDataDto } from '../dto/device.dto';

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

export type DeviceDetailData = DeviceData & {
  user: SafeUser;
};
