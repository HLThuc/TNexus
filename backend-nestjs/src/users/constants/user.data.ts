import { CreateUserDto } from '../dto/user.dto';
import { User } from '../entities/user.entity';

export enum UserRoleEnum {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  USER = 'USER',
}

export const UserRoleMap = {
  SUPER_ADMIN: 1,
  ADMIN: 2,
  USER: 3,
};

export const UserRoles = ['SUPER_ADMIN', 'ADMIN', 'USER'];

export enum UserStatusEnum {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
  FORCE_CHANGE = 'FORCE_CHANGE',
}

export type CreateUserData = InstanceType<typeof CreateUserDto>;
export type SafeUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'status' | 'parentId' | 'createdAt'>;
