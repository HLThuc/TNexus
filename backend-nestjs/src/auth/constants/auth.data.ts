import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';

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
