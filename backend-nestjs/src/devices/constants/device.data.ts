export enum DeviceStatusEnum {
  OFFLINE = 'offline',
  ONLINE = 'online',
}

export type DeviceStatusRq = {
  resolve: (isOnline: boolean) => void;
  reject: (reason: any) => void;
  timer: NodeJS.Timeout;
};
