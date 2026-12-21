import { DeviceData } from '@/devices/constants/device.data';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { UserRoleEnum } from '@/users/constants/user.data';
import { MqttClient } from 'mqtt';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed } from '../../helpers/db.helper';
import { connectMqttClient } from '../../helpers/mqtt.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type DeviceCreateResponse = {
  success: boolean;
  data: DeviceData;
};

type RpcResponse = {
  success: boolean;
  data: unknown;
};

describe('RPC (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'RpcAdmin@123';
  const normalPassword = 'RpcUser@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;
  let deviceClient: MqttClient | undefined;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
  });

  beforeEach(async () => {
    await resetDatabase(true);
    await redisClient.flushdb();
  });

  afterEach(async () => {
    if (deviceClient) {
      await deviceClient.endAsync();
      deviceClient = undefined;
    }
  });

  afterAll(async () => {
    await resetDatabase(false);
    await closeDatabase();
    await redisClient.quit();
  });

  it('sends one-way and two-way RPC requests over MQTT', async () => {
    const user = await createUser(api(), adminAccessToken, {
      email: 'rpc-roundtrip@example.com',
      name: 'RPC Roundtrip User',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const createDeviceResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name: 'RPC Roundtrip Device' });
    expect(createDeviceResponse.statusCode).toBe(201);
    const device = (createDeviceResponse.body as DeviceCreateResponse).data;

    deviceClient = await connectMqttClient({
      clientId: device.token,
      username: device.token,
      password: '',
      clean: true,
      connectTimeout: 4000,
      reconnectPeriod: 0,
    });

    const oneWayRequestTopic = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.rpc}/oneway/request/+`;
    const twoWayRequestTopic = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.rpc}/twoway/request/+`;
    await deviceClient.subscribeAsync([oneWayRequestTopic, twoWayRequestTopic]);

    const oneWayPayload = { method: 'setSamplingInterval', params: { seconds: 30 } };
    const oneWayPrefix = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.rpc}/oneway/request/`;
    const oneWayRequestPromise = new Promise<{ topic: string; payload: Buffer }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for one-way MQTT RPC request')), 10000);
      deviceClient?.on('message', (topic, payload) => {
        if (!topic.startsWith(oneWayPrefix)) return;
        clearTimeout(timeout);
        resolve({ topic, payload });
      });
    });
    const oneWayResponse = await api()
      .post(`/api/v1/rpc/oneway/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ timeout: 5, persistent: false, data: oneWayPayload });
    expect(oneWayResponse.statusCode).toBe(201);
    expect(oneWayResponse.body as { success: boolean }).toEqual({ success: true });

    const oneWayRequest = await oneWayRequestPromise;
    expect(oneWayRequest.topic.slice(oneWayPrefix.length)).toEqual(expect.any(String));
    expect(JSON.parse(oneWayRequest.payload.toString()) as typeof oneWayPayload).toEqual(oneWayPayload);

    const rpcPayload = { method: 'getTemperature', params: { unit: 'celsius' } };
    const deviceReply = { result: { temperature: 23.5 }, status: 'SUCCESS' };
    const prefix = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.rpc}/twoway/request/`;
    const rpcRequestPromise = new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for MQTT RPC request')), 10000);
      deviceClient?.on('message', (topic) => {
        if (!topic.startsWith(prefix)) return;
        clearTimeout(timeout);
        resolve(topic);
      });
    });

    const rpcResponsePromise = api()
      .post(`/api/v1/rpc/twoway/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ timeout: 5, persistent: false, data: rpcPayload })
      .then((response) => {
        expect(response.statusCode).toBe(201);
        return response.body as RpcResponse;
      });

    const rpcRequestTopic = await rpcRequestPromise;
    const rpcId = rpcRequestTopic.slice(prefix.length);
    await deviceClient.publishAsync(
      `${MqttPrefixUrl}/${device.token}/rpc/twoway/response/${rpcId}`,
      JSON.stringify(deviceReply),
    );

    const rpcResponse = await rpcResponsePromise;
    expect(rpcResponse).toEqual({ success: true, data: JSON.stringify(deviceReply) });
  });
});

jest.setTimeout(60000);
