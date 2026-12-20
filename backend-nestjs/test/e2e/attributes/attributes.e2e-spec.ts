import { AttributeData, AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceData } from '@/devices/constants/device.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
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

type AttributeResponse = {
  success: boolean;
  data: AttributeData;
};

type SuccessResponse = {
  success: boolean;
};

describe('Attributes (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'AttributesAdmin@123';
  const normalPassword = 'AttributesUser@123';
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

  async function createOwnedDevice(email: string, name: string) {
    const user = await createUser(api(), adminAccessToken, {
      email,
      name,
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const createResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name });

    expect(createResponse.statusCode).toBe(201);
    const device = (JSON.parse(createResponse.text) as DeviceCreateResponse).data;

    return { userLogin, device };
  }

  it('saves, retrieves, updates, filters, and deletes REST attributes', async () => {
    const { userLogin, device } = await createOwnedDevice('attributes-crud@example.com', 'Attributes CRUD Sensor');
    const path = `/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${device.id}`;

    // make sure empty
    const initialResponse = await api().get(path).set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(initialResponse.statusCode).toBe(200);
    expect(JSON.parse(initialResponse.text) as AttributeResponse).toEqual({ success: true, data: {} });

    // save attributes
    const saveResponse = await api()
      .post(path)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ data: { status: 'ready', temperature: 24.5, config: { unit: 'celsius' } } });

    expect(saveResponse.statusCode).toBe(201);
    expect(saveResponse.body as SuccessResponse).toEqual({ success: true });

    // get attributes
    const getResponse = await api().get(path).set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(getResponse.statusCode).toBe(200);
    const attributes = JSON.parse(getResponse.text) as AttributeResponse;
    expect(attributes.success).toBe(true);
    expect(attributes.data).toEqual({
      status: { value: 'ready', timestamp: expect.any(Number) as number },
      temperature: { value: 24.5, timestamp: expect.any(Number) as number },
      config: { value: { unit: 'celsius' }, timestamp: expect.any(Number) as number },
    });

    // get attributes with filter
    const filteredResponse = await api()
      .get(path)
      .query({ metricName: 'status,config' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(filteredResponse.statusCode).toBe(200);
    const filtered = JSON.parse(filteredResponse.text) as AttributeResponse;
    expect(filtered.success).toBe(true);
    expect(Object.keys(filtered.data).sort()).toEqual(['config', 'status']);
    expect(filtered.data.status.value).toBe('ready');
    expect(filtered.data.config.value).toEqual({ unit: 'celsius' });

    // update attributes status
    const updateResponse = await api()
      .post(path)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ data: { status: 'active' } });

    expect(updateResponse.statusCode).toBe(201);
    expect(JSON.parse(updateResponse.text) as SuccessResponse).toEqual({ success: true });

    // get last update attribute
    const updatedResponse = await api()
      .get(path)
      .query({ metricName: 'status' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(updatedResponse.statusCode).toBe(200);
    const updatedAttributes = JSON.parse(updatedResponse.text) as AttributeResponse;
    expect(updatedAttributes.success).toBe(true);
    expect(updatedAttributes.data.status).toEqual({ value: 'active', timestamp: expect.any(Number) as number });
    expect(updatedAttributes.data.status.timestamp).toBeGreaterThan(attributes.data.status.timestamp);

    // delete attribute
    const deleteResponse = await api()
      .delete(path)
      .query({ metricName: 'status,config' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(deleteResponse.statusCode).toBe(200);
    expect(JSON.parse(deleteResponse.text) as SuccessResponse).toEqual({ success: true });

    const afterDeleteResponse = await api().get(path).set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(afterDeleteResponse.statusCode).toBe(200);
    expect(JSON.parse(afterDeleteResponse.text) as AttributeResponse).toEqual({
      success: true,
      data: { temperature: { value: 24.5, timestamp: expect.any(Number) as number } },
    });
  });

  it('blocks a user from accessing another users attributes', async () => {
    // create a device belong owner but try CRUD by outsider user
    const owner = await createOwnedDevice('attributes-owner@example.com', 'Attributes Owner Sensor');
    const outsider = await createUser(api(), adminAccessToken, {
      email: 'attributes-outsider@example.com',
      name: 'Attributes Outsider',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const outsiderLogin = await login(api(), outsider.email, normalPassword);
    const path = `/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${owner.device.id}`;

    // try to save
    const saveResponse = await api()
      .post(path)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({ data: { status: 'unauthorized' } });

    expect(saveResponse.statusCode).toBe(404);
    expect((JSON.parse(saveResponse.text) as { message: string }).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);

    // try to get
    const getResponse = await api().get(path).set('Authorization', `Bearer ${outsiderLogin.accessToken}`);

    expect(getResponse.statusCode).toBe(404);
    expect((JSON.parse(getResponse.text) as { message: string }).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);

    // try to delete
    const deleteResponse = await api()
      .delete(path)
      .query({ metricName: 'status' })
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);

    expect(deleteResponse.statusCode).toBe(404);
    expect((JSON.parse(deleteResponse.text) as { message: string }).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);
  });
});

jest.setTimeout(60000);
