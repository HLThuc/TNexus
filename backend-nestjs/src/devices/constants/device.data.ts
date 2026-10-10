import { UserRoleEnum } from '@/users/constants/user.data';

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

export type DeviceData = {
  id: string;
  userId: string;
  name: string;
  token: string;
  status: DeviceStatusEnum;
  userParentId?: string | null;
  userRole?: UserRoleEnum;
};
