import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type DeviceCreateResponse = {
  success: boolean;
  data: DeviceData;
};

type DeviceGetResponse = {
  success: boolean;
  data: DeviceData;
};

type DeviceListResponse = {
  success: boolean;
  data: DeviceData[];
  pagination: {
    page: number;
    limit: number;
    totalPage: number;
    totalItem: number;
    canNext: boolean;
    canPrev: boolean;
  };
};

describe('Devices (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'DeviceAdmin@123';
  const normalPassword = 'DeviceUser@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
  });

  afterAll(async () => {
    await resetDatabase(false);
    await closeDatabase();
    await redisClient.quit();
  });

  it('creates, lists, retrieves, updates, and deletes an owned device', async () => {
    const user = await createUser(api(), adminAccessToken, {
      email: 'devices-one@example.com',
      name: 'Devices User',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const createResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name: 'Greenhouse sensor' });

    expect(createResponse.statusCode).toBe(201);
    const created = (JSON.parse(createResponse.text) as DeviceCreateResponse).data;
    expect(created).toEqual({
      id: expect.any(String) as string,
      name: 'Greenhouse sensor',
      status: DeviceStatusEnum.OFFLINE,
      token: expect.any(String) as string,
      userId: user.id,
    });

    const listResponse = await api()
      .get('/api/v1/devices')
      .query({ page: 1, limit: 10 })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(listResponse.statusCode).toBe(200);
    const listed = JSON.parse(listResponse.text) as DeviceListResponse;
    expect(listed.success).toBe(true);
    expect(listed.data).toEqual([
      {
        id: created.id,
        name: 'Greenhouse sensor',
        status: DeviceStatusEnum.OFFLINE,
        token: created.token,
        userId: user.id,
      },
    ]);
    expect(listed.pagination).toEqual({
      page: 1,
      limit: 10,
      totalPage: 1,
      totalItem: 1,
      canNext: false,
      canPrev: false,
    });

    const getResponse = await api()
      .get(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(getResponse.statusCode).toBe(200);
    const fetched = JSON.parse(getResponse.text) as DeviceGetResponse;
    expect(fetched.success).toBe(true);
    expect(fetched.data.id).toBe(created.id);
    expect(fetched.data.name).toBe('Greenhouse sensor');
    expect(fetched.data.token).toBe(created.token);
    expect(fetched.data.userId).toBe(user.id);
    expect(fetched.data.status).toBe(DeviceStatusEnum.OFFLINE);

    const updateResponse = await api()
      .patch(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name: 'Greenhouse sensor updated' });

    expect(updateResponse.statusCode).toBe(200);
    const updated = (JSON.parse(updateResponse.text) as DeviceGetResponse).data;
    expect(updated).toEqual({
      id: created.id,
      name: 'Greenhouse sensor updated',
      status: DeviceStatusEnum.OFFLINE,
      token: created.token,
      userId: user.id,
    });

    expect(await redisClient.exists(RedisKey.cacheDeviceById(created.id))).toBe(0);
    expect(await redisClient.exists(RedisKey.cacheDeviceByToken(created.token))).toBe(0);

    const deleteResponse = await api()
      .delete(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(deleteResponse.statusCode).toBe(200);
    expect(JSON.parse(deleteResponse.text)).toEqual({ success: true });

    const deletedGetResponse = await api()
      .get(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deletedGetResponse.statusCode).toBe(404);
    expect((JSON.parse(deletedGetResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.DEVICE_NOT_FOUND,
    );
  });

  it('enforces the normal-user device creation limit', async () => {
    const user = await createUser(api(), adminAccessToken, {
      email: 'devices-limit@example.com',
      name: 'Devices Limit User',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    for (let index = 1; index <= 2; index += 1) {
      const response = await api()
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${userLogin.accessToken}`)
        .send({ name: `Limit device ${index}` });
      expect(response.statusCode).toBe(201);
    }

    const thirdResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name: 'Limit device 3' });

    expect(thirdResponse.statusCode).toBe(400);
    expect((JSON.parse(thirdResponse.text) as { message: string }).message).toBe(ExceptionMessages.MAX_DEVICES_REACHED);
  });

  it('blocks a normal user from another users device', async () => {
    const owner = await createUser(api(), adminAccessToken, {
      email: 'devices-owner@example.com',
      name: 'Devices Owner',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const outsider = await createUser(api(), adminAccessToken, {
      email: 'devices-outsider@example.com',
      name: 'Devices Outsider',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const ownerLogin = await login(api(), owner.email, normalPassword);
    const outsiderLogin = await login(api(), outsider.email, normalPassword);

    const createResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${ownerLogin.accessToken}`)
      .send({ name: 'Private sensor' });
    expect(createResponse.statusCode).toBe(201);
    const created = (JSON.parse(createResponse.text) as DeviceCreateResponse).data;

    const getResponse = await api()
      .get(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);
    expect(getResponse.statusCode).toBe(403);
    expect((JSON.parse(getResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS,
    );

    const updateResponse = await api()
      .patch(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({ name: 'Unauthorized rename' });
    expect(updateResponse.statusCode).toBe(403);
    expect((JSON.parse(updateResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS,
    );

    const deleteResponse = await api()
      .delete(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(403);
    expect((JSON.parse(deleteResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS,
    );
  });

  it('requires at least one field when updating a device', async () => {
    const user = await createUser(api(), adminAccessToken, {
      email: 'devices-empty-update@example.com',
      name: 'Devices Empty Update',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const createResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name: 'Validation sensor' });
    expect(createResponse.statusCode).toBe(201);
    const created = (JSON.parse(createResponse.text) as DeviceCreateResponse).data;

    const emptyUpdate = await api()
      .patch(`/api/v1/devices/${created.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({});
    expect(emptyUpdate.statusCode).toBe(400);
    expect((JSON.parse(emptyUpdate.text) as { message: string }).message).toBe(
      ExceptionMessages.UPDATE_FIELDS_REQUIRED,
    );
  });

  it('rejects invalid device pagination', async () => {
    const user = await createUser(api(), adminAccessToken, {
      email: 'devices-invalid-page@example.com',
      name: 'Devices Invalid Page',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const invalidPage = await api()
      .get('/api/v1/devices')
      .query({ page: 0 })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(invalidPage.statusCode).toBe(400);
  });
});
