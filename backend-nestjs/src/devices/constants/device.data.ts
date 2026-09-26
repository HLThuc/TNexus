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
