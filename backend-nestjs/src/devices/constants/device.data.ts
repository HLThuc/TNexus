import { UserRoleEnum } from '@/users/constants/user.data';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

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

export class DeviceDataDto {
  @IsNotEmpty()
  @IsString()
  id!: string;

  @IsNotEmpty()
  @IsString()
  userId!: string;

  @IsNotEmpty()
  @IsString()
  name!: string;

  @IsNotEmpty()
  @IsString()
  token!: string;

  @IsNotEmpty()
  @IsString()
  status!: DeviceStatusEnum;

  @IsOptional()
  @IsString()
  userParentId?: string | null;

  @IsOptional()
  @IsEnum(UserRoleEnum)
  userRole?: UserRoleEnum;
}
