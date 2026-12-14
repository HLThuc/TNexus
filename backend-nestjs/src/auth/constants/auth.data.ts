import { SafeUser, UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { RegisterUserDto } from '../dto/auth.dto';

export interface JwtPayload {
  email: string;
  id: string;
  role: UserRoleEnum;
  status: UserStatusEnum;
}

export type RefreshPayload = {
  id: string;
  jti: string;
};

export type JwtFullData = JwtPayload & {
  iat: number;
  exp: number;
};

export type RegisterUserData = InstanceType<typeof RegisterUserDto>;

export type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user: SafeUser;
};
