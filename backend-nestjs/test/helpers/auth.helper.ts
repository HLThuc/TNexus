import { LoginResponse } from '@/auth/constants/auth.data';
import { SafeUser } from '@/auth/dto/auth.dto';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { CreateUserData } from '@/users/constants/user.data';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import request from 'supertest';

export type CreateUserResponse = {
  success: boolean;
  data: SafeUser;
};

export function parseToken<T>(token: string): T | null {
  const jwt = new JwtService();
  const rawToken = token.startsWith('Bearer ') ? token.slice(7) : token;
  const decoded = jwt.decode<T>(rawToken);
  return decoded;
}

/** Authenticate through the real HTTP API and return the login response. */
export async function login(api: ReturnType<typeof request>, email: string, password: string): Promise<LoginResponse> {
  const response = await api.post('/api/v1/auth/login').send({ email, password });
  expect(response.statusCode).toBe(201);
  return JSON.parse(response.text) as LoginResponse;
}

/** Ensure the seeded admin password is active using the forgot/reset password flow. */
export async function ensureAdminPassword(
  api: ReturnType<typeof request>,
  redisClient: Redis,
  email: string,
  newPassword: string,
): Promise<void> {
  await redisClient.del(RedisKey.forgotPasswordToken(email));

  const forgotResponse = await api.post('/api/v1/auth/forgot-password').send({ email });
  expect(forgotResponse.statusCode).toBe(201);

  const token = await redisClient.get(RedisKey.forgotPasswordToken(email));
  expect(typeof token).toBe('string');

  const resetResponse = await api.post('/api/v1/auth/reset-password').send({
    email,
    newPassword,
    token,
  });
  expect(resetResponse.statusCode).toBe(201);
}

/** Create a user through the real users API with an administrator bearer token. */
export async function createUser(
  api: ReturnType<typeof request>,
  adminAccessToken: string,
  payload: Pick<CreateUserData, 'email' | 'name' | 'password' | 'role'>,
): Promise<CreateUserResponse['data']> {
  const response = await api.post('/api/v1/users').set('Authorization', `Bearer ${adminAccessToken}`).send(payload);

  expect(response.statusCode).toBe(201);
  return (JSON.parse(response.text) as CreateUserResponse).data;
}
