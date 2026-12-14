import { LoginResponse, RefreshPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { EMAIL_TEMPLATE_PATH_MAP, EmailTemplateTypeEnum } from '@/shared/email/constants/email.data';
import { sleep } from '@/shared/utils/common.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { EmailService } from '@/worker/email/email.service';
import { ConfigService } from '@nestjs/config';
import { readFile } from 'fs/promises';
import request from 'supertest';
import { parseToken } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

describe('Auth (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const userEmail = 'user@example.com';
  const userPassword = 'userpassword';
  const newPassword = '12345678';
  const redisClient = createRedisClient();
  let refreshToken: string;
  if (!adminEmail) throw new Error('admin email is empty');

  beforeEach(async () => {});

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
  });

  afterAll(async () => {
    await closeDatabase();
    await redisClient.quit();
  });

  it('should force admin change default password', async () => {
    const response = await api().post('/api/v1/auth/login').send({
      email: adminEmail,
      password: adminPassword,
    });
    expect(response.status).toBe(400);
    expect((JSON.parse(response.text) as { message: string })?.message).toBe(
      ExceptionMessages.MUST_CHANGE_PASSWORD_FIRST,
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
    const resData = JSON.parse(response.text) as LoginResponse;
    expect(resData).toEqual({
      accessToken: expect.any(String) as string,
      refreshToken: expect.any(String) as string,
      user: {
        id: '1',
        email: adminEmail,
        name: 'Super Admin',
        parentId: null,
        role: UserRoleEnum.SUPER_ADMIN,
        status: UserStatusEnum.ACTIVE,
        createdAt: expect.any(String) as string,
      },
    });

    const parsedRefreshToken = parseToken<RefreshPayload>(resData.refreshToken);
    expect(parsedRefreshToken?.jti).toBeTruthy();
    if (!parsedRefreshToken) throw new Error('refresh token is null');
    refreshToken = resData.refreshToken;
    const redisCache = await redisClient.get(RedisKey.refreshToken(parsedRefreshToken?.jti || 'unk'));
    expect(redisCache).toBe(parsedRefreshToken?.id);
  });

  it('logout', async () => {
    expect(refreshToken).toBeTruthy();
    const parsedRefreshToken = parseToken<RefreshPayload>(refreshToken);
    expect(parsedRefreshToken?.jti).toBeTruthy();
    const response = await api().post('/api/v1/auth/logout').send({ refreshToken });
    expect(response.statusCode).toBe(201);
    const redisCache = await redisClient.get(RedisKey.refreshToken(parsedRefreshToken?.jti || 'unk'));
    expect(redisCache).toBeFalsy();
  });

  it('register using email', async () => {
    await redisClient.del(RedisKey.emailSend(userEmail));
    await redisClient.del(RedisKey.registerEmailOtp(userEmail));

    const payload = {
      email: userEmail,
      name: 'user name',
      password: userPassword,
      otp: 'xxxxxxx',
    };
    const response = await api().post('/api/v1/auth/register').send(payload);
    expect(response.statusCode).toBe(400);
    expect((JSON.parse(response.text) as { message: string }).message).toBe(ExceptionMessages.OTP_EXPIRED);

    const otpResponse = await api().post('/api/v1/auth/send-otp').send({ email: userEmail });
    expect(otpResponse.statusCode).toBe(201);

    // verify email send
    const otp = await redisClient.hget(RedisKey.registerEmailOtp(userEmail), 'otp');
    expect(typeof otp).toBe('string');
    const templatePath = EMAIL_TEMPLATE_PATH_MAP[EmailTemplateTypeEnum.OTP];
    let emailHtml = await readFile(templatePath, { encoding: 'utf-8' });
    emailHtml = new EmailService(new ConfigService(), null as unknown as RedisService).renderTemplate(emailHtml, {
      otp,
    });
    expect(emailHtml).toBeTruthy();
    const subject = 'Your Verification Code';
    await sleep(1000);
    const redisHtml = await redisClient.hget(RedisKey.emailSend(userEmail), 'html');
    const redisSubject = await redisClient.hget(RedisKey.emailSend(userEmail), 'subject');
    expect(redisHtml).toEqual(emailHtml);
    expect(redisSubject).toEqual(subject);

    payload.otp = otp || 'wrong otp';
    const response1 = await api().post('/api/v1/auth/register').send(payload);
    expect(response1.statusCode).toBe(201);
  });
});
