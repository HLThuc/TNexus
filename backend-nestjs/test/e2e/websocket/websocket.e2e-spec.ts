import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceData } from '@/devices/constants/device.data';
import { EventTypeEnum } from '@/events/constants/event.data';
import { sleep } from '@/shared/utils/common.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import request from 'supertest';
import WebSocket from 'ws';
import { createUser, login } from '../../helpers/auth.helper';
import { closeDatabase } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');
const websocketUrl = `ws://localhost:${process.env.WEBSOCKET_PORT ?? 4000}/ws/v1`;

function nextMessage(socket: WebSocket, timeoutMs = 5000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
    }, timeoutMs);
    const onMessage = (data: WebSocket.RawData) => {
      clearTimeout(timeout);
      const text = Buffer.isBuffer(data)
        ? data.toString('utf8')
        : data instanceof ArrayBuffer
          ? Buffer.from(data).toString('utf8')
          : Buffer.concat(data).toString('utf8');
      resolve(JSON.parse(text) as Record<string, unknown>);
    };
    socket.once('message', onMessage);
  });
}

function waitForOpen(socket: WebSocket, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(`WebSocket connection timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
    socket.once('open', () => {
      clearTimeout(timeout);
      resolve();
    });
    socket.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

function closeSocket(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return Promise.resolve();
  return new Promise((resolve) => {
    socket.once('close', () => resolve());
    if (socket.readyState === WebSocket.CONNECTING) {
      socket.once('open', () => socket.close());
    } else {
      socket.close();
    }
  });
}

describe('WebSocket (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'Admin@123456';
  const normalPassword = 'WebsocketUser@123';
  const redisClient = createRedisClient();
  let adminAccessToken: string;
  let userAccessToken: string;
  let userId: string;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
    const user = await createUser(api(), adminAccessToken, {
      email: 'websocket-e2e@example.com',
      name: 'WebSocket E2E User',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    userId = user.id;
    userAccessToken = (await login(api(), 'websocket-e2e@example.com', normalPassword)).accessToken;
    await sleep(500);
  });

  afterAll(async () => {
    await closeDatabase();
    await redisClient.quit();
  });

  it('delivers a user-created event to an EVENT subscriber', async () => {
    const socket = new WebSocket(websocketUrl);
    const eventEmail = 'websocket-event-created@example.com';
    try {
      await waitForOpen(socket);
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'EVENT', jwt: adminAccessToken } }));
      await expect(nextMessage(socket)).resolves.toEqual({ event: 'subscribed', clientId: 'EVENT:1' });

      const pushedMessage = nextMessage(socket);
      const createdUser = await createUser(api(), adminAccessToken, {
        email: eventEmail,
        name: 'WebSocket Created User',
        password: normalPassword,
        role: UserRoleEnum.USER,
      });

      await expect(pushedMessage).resolves.toMatchObject({
        type: EventTypeEnum.USER_CREATED,
        message: 'new user has beed created',
        detail: {
          email: eventEmail,
          name: 'WebSocket Created User',
          createdBy: '1',
        },
        status: UserStatusEnum.ACTIVE,
        id: expect.any(String) as string,
        timestamp: expect.any(String) as string,
      });
      expect(createdUser.email).toBe(eventEmail);
    } finally {
      await closeSocket(socket);
    }
  });

  it('delivers client attribute updates to a CLIENT-ATTRIBUTE subscriber after REST save', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      const deviceResponse = await api()
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ name: 'WebSocket E2E Device' });
      expect(deviceResponse.statusCode).toBe(201);
      const device = (deviceResponse.body as { data: DeviceData }).data;
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'CLIENT-ATTRIBUTE', jwt: userAccessToken } }));
      await expect(nextMessage(socket)).resolves.toEqual({
        event: 'subscribed',
        clientId: `CLIENT-ATTRIBUTE:${userId}`,
      });

      const pushedMessage = nextMessage(socket);
      const data = { status: 'ready', temperature: 24.5 };
      const response = await api()
        .post(`/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${device.id}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ data });
      expect(response.statusCode).toBe(201);
      expect(response.body).toEqual({ success: true });

      await expect(pushedMessage).resolves.toEqual({
        action: 'UPDATE',
        deviceId: device.id,
        scope: AttributeScopeEnum.CLIENT,
        data,
        timestamp: expect.any(Number) as number,
      });
    } finally {
      await closeSocket(socket);
    }
  });

  it('delivers telemetry updates to a TELEMETRY subscriber after REST save', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      const deviceResponse = await api()
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ name: 'WebSocket Telemetry E2E Device' });
      expect(deviceResponse.statusCode).toBe(201);
      const device = (deviceResponse.body as { data: DeviceData }).data;

      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'TELEMETRY', jwt: userAccessToken } }));
      await expect(nextMessage(socket)).resolves.toEqual({
        event: 'subscribed',
        clientId: `TELEMETRY:${userId}`,
      });

      const pushedMessage = nextMessage(socket);
      const data = { temperature: 27.5, active: true };
      const response = await api()
        .post(`/api/v1/telemetry/devices/${device.id}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ data });
      expect(response.statusCode).toBe(201);
      expect(response.body).toEqual({ success: true });

      await expect(pushedMessage).resolves.toEqual({
        action: 'UPDATE',
        deviceId: device.id,
        scope: 'TELEMETRY',
        data,
        timestamp: expect.any(Number) as number,
      });
    } finally {
      await closeSocket(socket);
    }
  });

  it('authenticates, subscribes to events, receives a pushed event, and unsubscribes', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'EVENT', jwt: userAccessToken } }));
      await expect(nextMessage(socket)).resolves.toEqual({ event: 'subscribed', clientId: `EVENT:${userId}` });

      const pushedMessage = nextMessage(socket);
      const event = {
        type: EventTypeEnum.ALARM_RAISED,
        status: 'ACTIVE',
        message: 'WebSocket E2E event',
        detail: { source: 'websocket-e2e' },
      };
      await redisClient.publish('EVENT', JSON.stringify({ topics: [userId], payload: JSON.stringify(event) }));
      await expect(pushedMessage).resolves.toEqual(event);

      socket.send(JSON.stringify({ event: 'unsubscribe', data: { channel: 'EVENT' } }));
      await expect(nextMessage(socket)).resolves.toEqual({ event: 'unsubscribed', clientId: `EVENT:${userId}` });
    } finally {
      await closeSocket(socket);
    }
  });

  it('rejects an invalid access token by not acknowledging the subscription', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'EVENT', jwt: 'invalid-token' } }));
      await expect(nextMessage(socket, 500)).rejects.toThrow('Timed out waiting for WebSocket message');
    } finally {
      await closeSocket(socket);
    }
  });

  it('rejects unsubscribe before successful authentication', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      socket.send(JSON.stringify({ event: 'unsubscribe', data: { channel: 'EVENT' } }));
      await expect(nextMessage(socket)).resolves.toEqual({
        event: 'unsubscription-failed',
        message: 'missing channel field or unverified client',
      });
    } finally {
      await closeSocket(socket);
    }
  });

  it('does not deliver an event after unsubscribing', async () => {
    const socket = new WebSocket(websocketUrl);
    try {
      await waitForOpen(socket);
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel: 'EVENT', jwt: userAccessToken } }));
      await nextMessage(socket);
      socket.send(JSON.stringify({ event: 'unsubscribe', data: { channel: 'EVENT' } }));
      await nextMessage(socket);

      const unexpectedMessage = nextMessage(socket, 500);
      await redisClient.publish(
        'EVENT',
        JSON.stringify({ topics: [userId], payload: JSON.stringify({ type: EventTypeEnum.ALARM_RAISED }) }),
      );
      await expect(unexpectedMessage).rejects.toThrow('Timed out waiting for WebSocket message');
    } finally {
      await closeSocket(socket);
    }
  });
});

jest.setTimeout(60000);
