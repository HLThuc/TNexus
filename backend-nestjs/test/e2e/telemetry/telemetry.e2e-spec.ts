import { DeviceData } from '@/devices/constants/device.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { TelemetryHistoryData, TelemetryLatestData } from '@/telemetry/constants/telemetry.data';
import { UserRoleEnum } from '@/users/constants/user.data';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed, waitForDatabaseRows } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type DeviceCreateResponse = {
  success: boolean;
  data: DeviceData;
};

type SuccessResponse = {
  success: boolean;
};

type TelemetryResponse = {
  success: boolean;
  data: TelemetryLatestData | TelemetryHistoryData;
};

type TelemetryDbRow = {
  deviceId: string;
  metricName: string;
  timestamp: Date;
  valInt: string | null;
  valDouble: number | null;
  valString: string | null;
  valBoolean: boolean | null;
  valJson: unknown;
};

describe('Telemetry (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'TelemetryAdmin@123';
  const normalPassword = 'TelemetryUser@123';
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
    const created = (JSON.parse(createResponse.text) as DeviceCreateResponse).data;

    return { user, userLogin, device: created };
  }

  it('posts telemetry, retrieves latest/history, and persists rows through the worker', async () => {
    const { userLogin, device } = await createOwnedDevice('telemetry-save@example.com', 'Telemetry Save Sensor');

    const startTs = Date.now() - 1000;
    const saveResponse = await api()
      .post(`/api/v1/telemetry/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        data: {
          temperature: 27.5,
          active: true,
          status: 'ok',
          reading: { unit: 'celsius' },
        },
      });

    expect(saveResponse.statusCode).toBe(201);
    expect(JSON.parse(saveResponse.text) as SuccessResponse).toEqual({ success: true });

    const latestResponse = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/latest`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(latestResponse.statusCode).toBe(200);
    const latest = JSON.parse(latestResponse.text) as TelemetryResponse;
    expect(latest.success).toBe(true);
    expect(latest.data).toEqual({
      temperature: { timestamp: expect.any(Number) as number, value: 27.5 },
      active: { timestamp: expect.any(Number) as number, value: true },
      status: { timestamp: expect.any(Number) as number, value: 'ok' },
      reading: { timestamp: expect.any(Number) as number, value: { unit: 'celsius' } },
    });

    const endTs = Date.now() + 1000;
    const rows = await waitForDatabaseRows<TelemetryDbRow>(
      `SELECT
         device_id::text AS "deviceId",
         metric_name AS "metricName",
         timestamp,
         val_int::text AS "valInt",
         val_double AS "valDouble",
         val_string AS "valString",
         val_boolean AS "valBoolean",
         val_json AS "valJson"
       FROM telemetry
       WHERE device_id = $1
         AND timestamp >= to_timestamp($2 / 1000.0)
       ORDER BY timestamp ASC`,
      [device.id, startTs],
      20000,
    );

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ deviceId: device.id, metricName: 'temperature', valDouble: 27.5 }),
        expect.objectContaining({ deviceId: device.id, metricName: 'active', valBoolean: true }),
        expect.objectContaining({ deviceId: device.id, metricName: 'status', valString: 'ok' }),
        expect.objectContaining({ deviceId: device.id, metricName: 'reading', valJson: { unit: 'celsius' } }),
      ]),
    );

    const historyResponse = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/history`)
      .query({ startTs, endTs, limit: 200, orderBy: 'ASC', metricName: 'temperature,active,status,reading' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(historyResponse.statusCode).toBe(200);
    const history = JSON.parse(historyResponse.text) as TelemetryResponse;
    expect(history.success).toBe(true);

    const historyData = history.data as TelemetryHistoryData;
    expect(historyData.temperature).toEqual([{ timestamp: expect.any(Number) as number, value: 27.5 }]);
    expect(historyData.active).toEqual([{ timestamp: expect.any(Number) as number, value: true }]);
    expect(historyData.status).toEqual([{ timestamp: expect.any(Number) as number, value: 'ok' }]);
    expect(historyData.reading).toEqual([{ timestamp: expect.any(Number) as number, value: { unit: 'celsius' } }]);

    expect(await redisClient.exists(RedisKey.telemetryLimit(device.id))).toBe(0);
    const response1 = await api()
      .post(`/api/v1/telemetry/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        data: {
          temperature: 30,
        },
      });
    expect(response1.statusCode).toBe(201);
    const latestResponse1 = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/latest?metricName=temperature`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(latestResponse1.statusCode).toBe(200);
    expect(JSON.parse(latestResponse1.text) as TelemetryResponse).toEqual({
      data: { temperature: { timestamp: expect.any(Number) as number, value: 30 } },
      success: true,
    });

    expect(await redisClient.exists(RedisKey.telemetryLimit(device.id))).toBe(1);

    const deleteResponse = await api()
      .delete(`/api/v1/telemetry/devices/${device.id}`)
      .query({ metricName: 'temperature' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(deleteResponse.statusCode).toBe(200);
    expect(await redisClient.exists(RedisKey.telemetryLimit(device.id))).toBe(0);
  });

  it('deletes selected telemetry metrics and prevents stale latest/history values', async () => {
    const { userLogin, device } = await createOwnedDevice('telemetry-delete@example.com', 'Telemetry Delete Sensor');

    const saveResponse = await api()
      .post(`/api/v1/telemetry/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ data: { humidity: 65, battery: 90 } });
    console.log('res: ', saveResponse.text, ` /api/v1/telemetry/devices/${device.id}  `, userLogin.accessToken);

    expect(saveResponse.statusCode).toBe(201);

    await waitForDatabaseRows<TelemetryDbRow>(
      `SELECT device_id::text AS "deviceId", metric_name AS "metricName"
       FROM device_latest_metrics
       WHERE device_id = $1 AND deleted_at IS NULL`,
      [device.id],
      20000,
    );

    const deleteResponse = await api()
      .delete(`/api/v1/telemetry/devices/${device.id}`)
      .query({ metricName: 'humidity' })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(deleteResponse.statusCode).toBe(200);
    expect(JSON.parse(deleteResponse.text) as SuccessResponse).toEqual({ success: true });

    const latestResponse = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/latest`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(latestResponse.statusCode).toBe(200);
    const latest = JSON.parse(latestResponse.text) as TelemetryResponse;
    expect(latest.success).toBe(true);
    expect(latest.data).toEqual({
      battery: { timestamp: expect.any(Number) as number, value: 90 },
    });

    const deletedRow = await waitForDatabaseRows<{ deletedAt: Date }>(
      `SELECT deleted_at AS "deletedAt"
       FROM device_latest_metrics
       WHERE device_id = $1 AND metric_name = $2 AND deleted_at IS NOT NULL`,
      [device.id, 'humidity'],
      5000,
    );
    expect(deletedRow).toHaveLength(1);
  });

  it('blocks telemetry access for a user outside device ownership', async () => {
    const owner = await createOwnedDevice('telemetry-owner@example.com', 'Telemetry Owner Sensor');

    const outsider = await createUser(api(), adminAccessToken, {
      email: 'telemetry-outsider@example.com',
      name: 'Telemetry Outsider',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const outsiderLogin = await login(api(), outsider.email, normalPassword);

    const saveResponse = await api()
      .post(`/api/v1/telemetry/devices/${owner.device.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({ data: { temperature: 99 } });

    expect(saveResponse.statusCode).toBe(404);
    expect((JSON.parse(saveResponse.text) as { message: string }).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);

    const latestResponse = await api()
      .get(`/api/v1/telemetry/devices/${owner.device.id}/latest`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);

    expect(latestResponse.statusCode).toBe(404);
    expect((JSON.parse(latestResponse.text) as { message: string }).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);
  });

  it('rejects a history range where endTs is not greater than startTs', async () => {
    const { userLogin, device } = await createOwnedDevice(
      'telemetry-history-validation@example.com',
      'Telemetry Validation Sensor',
    );

    const timestamp = Date.now();
    const response = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/history`)
      .query({ startTs: timestamp, endTs: timestamp })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(response.statusCode).toBe(403);
    expect((JSON.parse(response.text) as { message: string }).message).toBe(ExceptionMessages.END_TS_MUST_GREATER);
  });
});

jest.setTimeout(60000);
