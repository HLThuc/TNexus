import { EventFilterEnum, EventStatusEnum, EventTypeEnum, GetEventResponseData } from '@/events/constants/event.data';
import { UserRoleEnum } from '@/users/constants/user.data';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed, waitForDatabaseRows } from '../../helpers/db.helper';
import { createRedisClient, flushRedisAndLocalCache } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type EventListResponse = {
  success: boolean;
  data: GetEventResponseData[];
  count: number;
  finalEventId: string | null;
};

type EventCountResponse = {
  success: boolean;
  data: { count: number };
};

type SuccessResponse = {
  success: boolean;
};

type EventDbRow = {
  id: string;
  type: EventTypeEnum;
  status: EventStatusEnum;
  message: string;
  detail: { email: string; name: string; createdBy: string };
};

describe('Events (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'Admin@123456';
  const normalPassword = 'EventsUser@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;
  let adminId: string;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await flushRedisAndLocalCache(redisClient);
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
    adminId = adminLogin.user.id;
  });

  beforeEach(async () => {
    await resetDatabase(true);
    await redisClient.flushdb();
  });

  afterAll(async () => {
    await closeDatabase();
    await redisClient.quit();
  });

  async function createUserEvent(email: string, name: string) {
    const user = await createUser(api(), adminAccessToken, {
      email,
      name,
      password: normalPassword,
      role: UserRoleEnum.USER,
    });

    const [event] = await waitForDatabaseRows<EventDbRow>(
      `SELECT id::text AS id, type, status, message, detail
       FROM events
       WHERE type = $1 AND detail ->> 'email' = $2
       ORDER BY id DESC
       LIMIT 1`,
      [EventTypeEnum.USER_CREATED, email],
    );

    await waitForDatabaseRows<{ userId: string }>(
      `SELECT user_id::text AS "userId"
       FROM user_events
       WHERE user_id = $1 AND event_id = $2`,
      [adminId, event.id],
    );

    return { user, event };
  }

  it('lists generated user events, filters read state, and advances the read pointer', async () => {
    const { event } = await createUserEvent('events-created@example.com', 'Events Created User');

    const countResponse = await api()
      .get('/api/v1/notifications/count')
      .query({ filter: EventFilterEnum.NOT_READ })
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(countResponse.statusCode).toBe(200);
    expect(countResponse.body as EventCountResponse).toEqual({ success: true, data: { count: 1 } });

    const unreadResponse = await api()
      .get('/api/v1/notifications')
      .query({ filter: EventFilterEnum.NOT_READ, limit: 10 })
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(unreadResponse.statusCode).toBe(200);
    const unread = unreadResponse.body as EventListResponse;
    expect(unread).toEqual({
      success: true,
      data: [
        {
          id: event.id,
          isRead: false,
          type: EventTypeEnum.USER_CREATED,
          status: EventStatusEnum.ACTIVE,
          message: 'new user has beed created',
          detail: { email: 'events-created@example.com', name: 'Events Created User', createdBy: adminId },
          timestamp: expect.any(String) as string,
        },
      ],
      count: 1,
      finalEventId: event.id,
    });

    const markReadResponse = await api()
      .patch(`/api/v1/notifications/${event.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(markReadResponse.statusCode).toBe(200);
    expect(markReadResponse.body as SuccessResponse).toEqual({ success: true });

    const readCountResponse = await api()
      .get('/api/v1/notifications/count')
      .query({ filter: EventFilterEnum.IS_READ })
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(readCountResponse.statusCode).toBe(200);
    expect(readCountResponse.body as EventCountResponse).toEqual({ success: true, data: { count: 1 } });

    const readResponse = await api()
      .get('/api/v1/notifications')
      .query({ filter: EventFilterEnum.IS_READ, limit: 10 })
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(readResponse.statusCode).toBe(200);
    const read = readResponse.body as EventListResponse;
    expect(read.success).toBe(true);
    expect(read.data).toEqual([{ ...unread.data[0], isRead: true }]);
    expect(read.count).toBe(1);
    expect(read.finalEventId).toBe(event.id);

    const markAllResponse = await api()
      .post('/api/v1/notifications/read-pointer')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ uptoId: event.id });
    expect(markAllResponse.statusCode).toBe(201);
    expect(markAllResponse.body as SuccessResponse).toEqual({ success: true });

    const pointerRows = await waitForDatabaseRows<{ userId: string; lastEventId: string }>(
      `SELECT user_id::text AS "userId", last_event_id::text AS "lastEventId"
       FROM user_event_pointers
       WHERE user_id = $1`,
      [adminId],
    );
    expect(pointerRows).toEqual([{ userId: adminId, lastEventId: event.id }]);
  });
});

jest.setTimeout(60000);
