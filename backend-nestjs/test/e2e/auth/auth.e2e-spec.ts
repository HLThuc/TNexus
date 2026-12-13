import request from 'supertest';
import { RedisKey } from '../../../src/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '../../../src/users/constants/user.data';
import { closeDatabase, resetDatabase } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

describe('Auth (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const newPassword = '12345678';
  const redisClient = createRedisClient();
  if (!adminEmail) throw new Error('admin email is empty');

  beforeEach(async () => {
    await resetDatabase(true);
  });

  afterAll(async () => {
    await closeDatabase();
    await resetDatabase(false);
  });

  it('should force admin change default password', async () => {
    const response = await api().post('/api/v1/auth/login').send({
      email: adminEmail,
      password: adminPassword,
    });
    expect(response.status).toBe(400);
    expect((JSON.parse(response.text) as { message: string })?.message).toBe(
      'You should change your password after the account is initialized for the first time.',
    );
  });

  it('reset password', async () => {
    const response = await api().post('/api/v1/auth/forgot-password').send({
      email: adminEmail,
    });
    expect(response.status).toBe(201);
    const token = await redisClient.get(RedisKey.forgotPasswordToken(adminEmail));
    expect(token).toBeTruthy();
    const response1 = await api().post('/api/v1/auth/reset-password').send({
      email: adminEmail,
      newPassword: newPassword,
      token: token,
    });
    expect(response1.status).toBe(201);
  });

  it('should login successfully', async () => {
    const response = await api().post('/api/v1/auth/login').send({
      email: adminEmail,
      password: newPassword,
    });
    expect(response.status).toBe(201);
    expect(JSON.parse(response.text)).toEqual({
      accessToken: expect.any(String) as string,
      refreshToken: expect.any(String) as string,
      user: {
        id: '1',
        email: adminEmail,
        name: 'Super Admin',
        parentId: null,
        role: UserRoleEnum.SUPER_ADMIN,
        status: UserStatusEnum.ACTIVE,
      },
    });
  });
});
