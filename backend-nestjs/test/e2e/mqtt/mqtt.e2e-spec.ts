import { AttributeData, AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { LoginResponse } from '@/auth/constants/auth.data';
import { DeviceData } from '@/devices/constants/device.data';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { MqttDownstreamTopics } from '@/shared/utils/mqtt.util';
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

type SuccessResponse = {
  success: boolean;
};

describe('MQTT (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'MqttAdmin@123';
  const normalPassword = 'MqttUser@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;
  let deviceClient: MqttClient | undefined;
  let device: DeviceData;
  let userLogin: LoginResponse;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
    const createRes = await createOwnedDevice('mqtt-shared-sub@example.com', 'MQTT Shared Subscription Device');
    device = createRes.device;
    userLogin = createRes.userLogin;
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

  async function createOwnedDevice(email: string, name: string) {
    const user = await createUser(api(), adminAccessToken, {
      email,
      name,
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);

    const response = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ name });
    expect(response.statusCode).toBe(201);

    return { userLogin, device: (response.body as DeviceCreateResponse).data };
  }

  it('subscribes to shared attribute updates published through the REST API', async () => {
    deviceClient = await connectMqttClient({
      clientId: device.token,
      username: device.token,
      password: '',
      clean: true,
      connectTimeout: 4000,
      reconnectPeriod: 0,
    });

    // test sub shared att
    const sharedDownstreamTopic = MqttDownstreamTopics.sharedAttributeDownstream(device.token);
    await deviceClient.subscribeAsync([sharedDownstreamTopic]);

    const messages: Array<{ topic: string; payload: Buffer }> = [];
    deviceClient.on('message', (topic, payload) => messages.push({ topic, payload }));

    const clientAttributes = { firmware: '1.2.3', deviceName: 'Sensor A' };
    const sharedAttributes = { samplingInterval: 30, enabled: true };

    // use REST API to save client att
    const clientSaveResponse = await api()
      .post(`/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ data: clientAttributes });
    expect(clientSaveResponse.statusCode).toBe(201);
    expect(clientSaveResponse.body as SuccessResponse).toEqual({ success: true });

    // use REST API to save shared att
    const sharedSaveResponse = await api()
      .post(`/api/v1/attributes/${AttributeScopeEnum.SHARED}/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ data: sharedAttributes });
    expect(sharedSaveResponse.statusCode).toBe(201);
    expect(sharedSaveResponse.body as SuccessResponse).toEqual({ success: true });

    // should receive shared att msg
    const sharedDownstreamMessage = await waitForMqttMessage(messages, sharedDownstreamTopic);
    expect(JSON.parse(sharedDownstreamMessage.toString()) as typeof sharedAttributes).toEqual(sharedAttributes);
    // RPC request/response roundtrip is covered by rpc.e2e-spec.ts.
    deviceClient.end();
  });

  it('request to retrieve client/shared attributes', async () => {
    deviceClient = await connectMqttClient({
      clientId: device.token,
      username: device.token,
      password: '',
      clean: true,
      connectTimeout: 4000,
      reconnectPeriod: 0,
    });
    const messages: Array<{ topic: string; payload: Buffer }> = [];
    const clientResponsePrefix = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.attributes}/client/response/`;
    const sharedResponsePrefix = `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.attributes}/shared/response/`;
    const clientAttributes = { firmware: '1.2.3', deviceName: 'Sensor A' };
    const sharedAttributes = { samplingInterval: 30, enabled: true };
    deviceClient.on('message', (topic, payload) => messages.push({ topic, payload }));
    await deviceClient.subscribeAsync([`${clientResponsePrefix}+`, `${sharedResponsePrefix}+`]);

    // request client attributes
    const clientRequestId = 'client-attributes-request';
    const clientResponsePromise = waitForMqttMessage(messages, `${clientResponsePrefix}${clientRequestId}`);
    await deviceClient.publishAsync(
      `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.attributes}/client/request/${clientRequestId}`,
      JSON.stringify({ keys: Object.keys(clientAttributes) }),
    );

    const clientResponse = JSON.parse((await clientResponsePromise).toString()) as AttributeData;
    expect(Object.fromEntries(Object.entries(clientResponse).map(([key, item]) => [key, item.value]))).toEqual(
      clientAttributes,
    );

    // request shared attirbutes
    const sharedRequestId = 'shared-attributes-request';
    const sharedResponsePromise = waitForMqttMessage(messages, `${sharedResponsePrefix}${sharedRequestId}`);
    await deviceClient.publishAsync(
      `${MqttPrefixUrl}/${device.token}/${MqttScopeEnum.attributes}/shared/request/${sharedRequestId}`,
      JSON.stringify({ keys: Object.keys(sharedAttributes) }),
    );

    const sharedResponse = JSON.parse((await sharedResponsePromise).toString()) as AttributeData;
    expect(Object.fromEntries(Object.entries(sharedResponse).map(([key, item]) => [key, item.value]))).toEqual(
      sharedAttributes,
    );
    deviceClient.end();
  });
});

function waitForMqttMessage(
  messages: Array<{ topic: string; payload: Buffer }>,
  expectedTopic: string,
  timeoutMs = 10000,
): Promise<Buffer> {
  const existingMessage = messages.find((message) => message.topic === expectedTopic);
  if (existingMessage) return Promise.resolve(existingMessage.payload);

  return new Promise<Buffer>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for MQTT topic ${expectedTopic}`)), timeoutMs);
    const interval = setInterval(() => {
      const message = messages.find((item) => item.topic === expectedTopic);
      if (!message) return;
      clearTimeout(timeout);
      clearInterval(interval);
      resolve(message.payload);
    }, 20);
  });
}

jest.setTimeout(60000);
