import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceData } from '@/devices/constants/device.data';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { RuleActionTypeEnum, RuleConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { ExceptionMessages, WEEKDAY_MAP } from '@/shared/data/common.constant';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { Queue } from 'bullmq';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed, waitForDatabaseRows } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type RuleResponse = {
  success: boolean;
  data: Rule;
};

type RuleListResponse = {
  success: boolean;
  data: Rule[];
};

type SuccessResponse = {
  success: boolean;
};

type ErrorResponse = {
  message: string;
};

type RuleEventDbRow = {
  id: string;
  type: EventTypeEnum;
  status: EventStatusEnum;
  message: string;
  detail: {
    ruleId: string;
    userId: string;
    name: string;
  };
};

type RuleActionResponse = {
  ruleId: string;
  executionOrder: number;
  actionType: RuleActionTypeEnum;
  subCondition: null;
  actionConfig: null;
};

type RuleDetailResponse = Omit<Rule, 'user' | 'ruleActions'> & {
  user: {
    id: string;
    email: string;
    name: string;
    role: UserRoleEnum;
  };
  ruleActions: RuleActionResponse[];
};

describe('Rules (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'RulesAdmin@123';
  const normalPassword = 'RulesUser@123';
  const redisClient = createRedisClient();
  const ruleQueue = new Queue(QueueNameEnum.RULE, {
    connection: {
      host: 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: process.env.REDIS_PASSWORD,
      maxRetriesPerRequest: null,
    },
  });

  let adminAccessToken: string;
  const createdDevices: Array<{ id: string; token: string }> = [];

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
    for (const device of createdDevices) {
      await redisClient.publish(RedisChannel.DEVICE_UPDATE_DEL, JSON.stringify({ id: device.id, token: device.token }));
    }
    createdDevices.length = 0;
    await new Promise((resolve) => setTimeout(resolve, 100));
    await redisClient.flushdb();
  });

  afterAll(async () => {
    // await resetDatabase(false);
    await closeDatabase();
    await redisClient.quit();
    await ruleQueue.close();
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
    const body = response.body as { success: boolean; data: DeviceData };
    expect(body.success).toBe(true);

    createdDevices.push({ id: body.data.id, token: body.data.token });
    return { user, userLogin, device: body.data };
  }

  function thresholdCondition(deviceId: string, metricName: string) {
    return {
      type: RuleConditionTypeEnum.THRESHOLD,
      deviceId,
      metricName,
      scope: TelemetryScopeEnum.TELEMETRY,
      operator: CompareOperatorEnum.GT,
      value: 30,
    };
  }

  function noneAction() {
    return {
      actionType: RuleActionTypeEnum.NONE,
      actionConfig: null,
      subCondition: null,
      executionOrder: 0,
    };
  }

  function setTelemetryAction(deviceId: string, metricName: string, value: unknown) {
    return {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: {
        deviceId,
        scope: TelemetryScopeEnum.TELEMETRY,
        metricName,
        value,
      },
      subCondition: null,
      executionOrder: 0,
    };
  }

  async function createThresholdRule(
    accessToken: string,
    deviceId: string,
    name: string,
    metricName: string,
    isActive = true,
  ): Promise<Rule> {
    const condition = thresholdCondition(deviceId, metricName);
    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        minInterval: 60,
        isActive,
        condition,
        ruleActions: [noneAction()],
      });
    expect(response.statusCode).toBe(201);
    const body = response.body as RuleResponse;
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      id: expect.any(String) as string,
      userId: expect.any(String) as string,
      name,
      isActive,
      condition,
      minInterval: 60,
    });
    expect(body.data.ruleActions).toEqual([
      {
        ruleId: expect.any(String) as string,
        executionOrder: 0,
        actionType: RuleActionTypeEnum.NONE,
        subCondition: null,
        actionConfig: null,
      },
    ]);

    return body.data;
  }

  async function waitForRedisKey(key: string, expected: 0 | 1 = 1, timeoutMs = 10000): Promise<void> {
    const startedAt = Date.now();
    while (true) {
      if ((await redisClient.exists(key)) === expected) return;
      if (Date.now() - startedAt >= timeoutMs) {
        throw new Error(`Timed out waiting for Redis key ${key} to equal ${expected}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function waitForJobScheduler(ruleId: string, timeoutMs = 10000) {
    const startedAt = Date.now();
    while (true) {
      const scheduler = await ruleQueue.getJobScheduler(RedisKey.ruleScheduleJobId(ruleId));
      if (scheduler) return scheduler;
      if (Date.now() - startedAt >= timeoutMs) {
        throw new Error(`Timed out waiting for scheduler ${RedisKey.ruleScheduleJobId(ruleId)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function waitForRuleJob(ruleId: string, timeoutMs = 10000) {
    const startedAt = Date.now();
    while (true) {
      const job = await ruleQueue.getJob(RedisKey.ruleJobId(ruleId));
      if (job) return job;
      if (Date.now() - startedAt >= timeoutMs) {
        throw new Error(`Timed out waiting for job ${RedisKey.ruleJobId(ruleId)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function createScheduleRule(
    accessToken: string,
    name: string,
    condition: Record<string, unknown>,
    pattern: string,
  ): Promise<void> {
    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name, minInterval: 60, isActive: true, condition, ruleActions: [noneAction()] });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;
    expect(rule).toMatchObject({ name, isActive: true, minInterval: 60, condition });

    const scheduler = await waitForJobScheduler(rule.id);
    expect(scheduler).toMatchObject({
      key: RedisKey.ruleScheduleJobId(rule.id),
      pattern,
      tz: 'UTC',
    });

    const deleteResponse = await api().delete(`/api/v1/rules/${rule.id}`).set('Authorization', `Bearer ${accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  }

  it('creates an ONCE scheduled rule with a delayed job', async () => {
    const { userLogin } = await createOwnedDevice('rules-schedule-once@example.com', 'Rules Schedule Once Sensor');
    const startTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    startTime.setUTCSeconds(0, 0);

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Schedule Once',
        minInterval: 60,
        isActive: true,
        condition: { type: RuleConditionTypeEnum.ONCE, startTime: startTime.toISOString() },
        ruleActions: [noneAction()],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;
    const job = await waitForRuleJob(rule.id);
    expect(job.id).toBe(RedisKey.ruleJobId(rule.id));
    expect(typeof job.delay).toBe('number');
    expect(job.data).toMatchObject({ ruleId: rule.id, disableRuleAtRun: true });

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  it('creates a DAILY scheduled rule', async () => {
    const { userLogin } = await createOwnedDevice('rules-schedule-daily@example.com', 'Rules Schedule Daily Sensor');
    const startTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    startTime.setUTCSeconds(0, 0);
    await createScheduleRule(
      userLogin.accessToken,
      'Rules Schedule Daily',
      { type: RuleConditionTypeEnum.SCHEDULE_DAILY, startTime: startTime.toISOString(), timeZone: 'UTC' },
      `${startTime.getUTCMinutes()} ${startTime.getUTCHours()} * * *`,
    );
  });

  it('creates a WEEKLY scheduled rule', async () => {
    const { userLogin } = await createOwnedDevice('rules-schedule-weekly@example.com', 'Rules Schedule Weekly Sensor');
    const startTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    startTime.setUTCSeconds(0, 0);
    const weekDays = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
    const weekDay = weekDays[startTime.getUTCDay()];
    await createScheduleRule(
      userLogin.accessToken,
      'Rules Schedule Weekly',
      {
        type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
        startTime: startTime.toISOString(),
        days: [weekDay],
        timeZone: 'UTC',
      },
      `${startTime.getUTCMinutes()} ${startTime.getUTCHours()} * * ${WEEKDAY_MAP[weekDay]}`,
    );
  });

  it('creates a MONTHLY scheduled rule', async () => {
    const { userLogin } = await createOwnedDevice(
      'rules-schedule-monthly@example.com',
      'Rules Schedule Monthly Sensor',
    );
    const startTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    startTime.setUTCSeconds(0, 0);
    const day = startTime.getUTCDate();
    await createScheduleRule(
      userLogin.accessToken,
      'Rules Schedule Monthly',
      {
        type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
        startTime: startTime.toISOString(),
        days: [day],
        timeZone: 'UTC',
      },
      `${startTime.getUTCMinutes()} ${startTime.getUTCHours()} ${day} * *`,
    );
  });

  it('executes an ONCE rule SET_DATA action and persists telemetry', async () => {
    const { userLogin, device } = await createOwnedDevice('rules-action@example.com', 'Rules Action Sensor');
    const metricName = 'rules_action_output';
    const metricValue = { source: 'scheduled-rule', value: 42 };
    const startTime = new Date(Date.now() + 3000);

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Action Once',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.ONCE,
          startTime: startTime.toISOString(),
        },
        ruleActions: [setTelemetryAction(device.id, metricName, metricValue)],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;

    await new Promise((resolve) => setTimeout(resolve, 6000));

    const telemetryResponse = await api()
      .get(`/api/v1/telemetry/devices/${device.id}/history`)
      .query({
        startTs: Date.now() - 10000,
        endTs: Date.now() + 1000,
        limit: 200,
        orderBy: 'ASC',
        metricName,
      })
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(telemetryResponse.statusCode).toBe(200);
    const telemetry = telemetryResponse.body as {
      success: boolean;
      data: Record<string, Array<{ timestamp: number; value: unknown }>>;
    };
    expect(telemetry.success).toBe(true);
    expect(telemetry.data[metricName]).toEqual([
      {
        timestamp: expect.any(Number) as number,
        value: metricValue,
      },
    ]);

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  it('executes an ONCE rule SET_DATA action and persists a client attribute', async () => {
    const { userLogin, device } = await createOwnedDevice(
      'rules-attribute-action@example.com',
      'Rules Attribute Action Sensor',
    );
    const metricName = 'rules_attribute_output';
    const metricValue = { source: 'scheduled-rule', state: 'ready' };
    const startTime = new Date(Date.now() + 1500);

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Attribute Action Once',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.ONCE,
          startTime: startTime.toISOString(),
        },
        ruleActions: [
          {
            ...setTelemetryAction(device.id, metricName, metricValue),
            actionConfig: {
              deviceId: device.id,
              scope: AttributeScopeEnum.CLIENT,
              metricName,
              value: metricValue,
            },
          },
        ],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;

    await new Promise((resolve) => setTimeout(resolve, 3000));

    const attributeResponse = await api()
      .get(`/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${device.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);

    expect(attributeResponse.statusCode).toBe(200);
    expect(attributeResponse.body).toEqual({
      success: true,
      data: {
        [metricName]: {
          value: metricValue,
          timestamp: expect.any(Number) as number,
        },
      },
    });

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  async function waitForTelemetryMetric(
    accessToken: string,
    deviceId: string,
    metricName: string,
    expectedValue: unknown,
    timeoutMs = 10000,
  ): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const response = await api()
        .get(`/api/v1/telemetry/devices/${deviceId}/history`)
        .query({
          startTs: startedAt - 1000,
          endTs: Date.now() + 1000,
          limit: 200,
          orderBy: 'ASC',
          metricName,
        })
        .set('Authorization', `Bearer ${accessToken}`);

      const telemetry = response.body as {
        success: boolean;
        data: Record<string, Array<{ timestamp: number; value: unknown }>>;
      };
      if (
        response.statusCode === 200 &&
        telemetry.data[metricName]?.some((item) => JSON.stringify(item.value) === JSON.stringify(expectedValue))
      ) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Timed out waiting for telemetry metric ${metricName}`);
  }

  async function waitForClientAttribute(
    accessToken: string,
    deviceId: string,
    metricName: string,
    expectedValue: unknown,
    timeoutMs = 10000,
  ): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const response = await api()
        .get(`/api/v1/attributes/${AttributeScopeEnum.CLIENT}/devices/${deviceId}`)
        .set('Authorization', `Bearer ${accessToken}`);
      const data = response.body as {
        success: boolean;
        data: Record<string, { value: unknown; timestamp: number }>;
      };
      if (response.statusCode === 200 && data.data[metricName]?.value === expectedValue) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Timed out waiting for client attribute ${metricName}`);
  }

  it('executes a DAILY rule SET_DATA action and persists telemetry', async () => {
    const { userLogin, device } = await createOwnedDevice(
      'rules-daily-action@example.com',
      'Rules Daily Action Sensor',
    );
    const metricName = 'rules_daily_action_output';
    const metricValue = 'daily';
    const startTime = new Date(Date.now() + 61_000);
    startTime.setUTCSeconds(0, 0);
    const waitTime = startTime.getTime() - Date.now();

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Daily Action',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.SCHEDULE_DAILY,
          startTime: startTime.toISOString(),
          timeZone: 'UTC',
        },
        ruleActions: [setTelemetryAction(device.id, metricName, metricValue)],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;
    await waitForTelemetryMetric(userLogin.accessToken, device.id, metricName, metricValue, waitTime + 5_000);

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  it('executes a WEEKLY rule SET_DATA action and persists a client attribute', async () => {
    const { userLogin, device } = await createOwnedDevice(
      'rules-weekly-action@example.com',
      'Rules Weekly Action Sensor',
    );
    const metricName = 'rules_weekly_action_output';
    const metricValue = 'weekly';
    const weekDays = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
    const currentDay = new Date().getUTCDay();
    const targetDay = weekDays[(currentDay + 1) % weekDays.length];
    const startTime = new Date(Date.now() + 1500);

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Weekly Action',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
          startTime: startTime.toISOString(),
          days: [targetDay],
          timeZone: 'UTC',
        },
        ruleActions: [
          {
            ...setTelemetryAction(device.id, metricName, metricValue),
            actionConfig: {
              deviceId: device.id,
              scope: AttributeScopeEnum.CLIENT,
              metricName,
              value: metricValue,
            },
          },
        ],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;
    await waitForClientAttribute(userLogin.accessToken, device.id, metricName, metricValue, 3000);

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  it('executes a MONTHLY rule SET_DATA action and persists telemetry', async () => {
    const { userLogin, device } = await createOwnedDevice(
      'rules-monthly-action@example.com',
      'Rules Monthly Action Sensor',
    );
    const metricName = 'rules_monthly_action_output';
    const metricValue = 2026;
    const startTime = new Date(Date.now() + 1000);
    const tomorrow = new Date(startTime);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const targetDay = tomorrow.getUTCDate();

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Monthly Action',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
          startTime: startTime.toISOString(),
          days: [targetDay],
          timeZone: 'UTC',
        },
        ruleActions: [setTelemetryAction(device.id, metricName, metricValue)],
      });

    expect(response.statusCode).toBe(201);
    const rule = (response.body as RuleResponse).data;
    await waitForTelemetryMetric(userLogin.accessToken, device.id, metricName, metricValue, 10_000);

    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
  });

  it('creates, lists, retrieves, updates, and deletes an owned rule', async () => {
    const { user, userLogin, device } = await createOwnedDevice('rules-crud@example.com', 'Rules CRUD Sensor');
    const metricName = 'rules_crud_temperature';
    const condition = thresholdCondition(device.id, metricName);

    // create threshold rule
    const rule = await createThresholdRule(userLogin.accessToken, device.id, 'Rules CRUD Threshold', metricName, true);
    expect(rule.userId).toBe(user.id);
    expect(rule.ruleActions).toEqual([
      expect.objectContaining({
        ruleId: rule.id,
        executionOrder: 0,
        actionType: RuleActionTypeEnum.NONE,
        subCondition: null,
        actionConfig: null,
      }),
    ]);

    await waitForRedisKey(RedisKey.ruleMetadata(rule.id));

    // list rules
    const listResponse = await api().get('/api/v1/rules').set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(listResponse.statusCode).toBe(200);
    const listed = listResponse.body as RuleListResponse;
    expect(listed).toEqual({
      success: true,
      data: [
        {
          id: rule.id,
          userId: user.id,
          name: 'Rules CRUD Threshold',
          isActive: true,
          condition,
          minInterval: 60,
        },
      ],
    });

    // get rule detail by id
    const getResponse = await api()
      .get(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(getResponse.statusCode).toBe(200);
    const fetched = getResponse.body as RuleResponse & { data: RuleDetailResponse };
    expect(fetched).toEqual({
      success: true,
      data: {
        id: rule.id,
        userId: user.id,
        name: 'Rules CRUD Threshold',
        isActive: true,
        condition,
        minInterval: 60,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: UserRoleEnum.USER,
        },
        ruleActions: [
          {
            ruleId: rule.id,
            executionOrder: 0,
            actionType: RuleActionTypeEnum.NONE,
            subCondition: null,
            actionConfig: null,
          },
        ],
      },
    });

    // update rule
    const updatedCondition = thresholdCondition(device.id, 'rules_crud_humidity');
    const updateResponse = await api()
      .put(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules CRUD Updated',
        minInterval: 120,
        isActive: false,
        condition: updatedCondition,
        ruleActions: [noneAction()],
      });
    expect(updateResponse.statusCode).toBe(200);
    const updated = updateResponse.body as RuleResponse;
    expect(updated.success).toBe(true);
    expect(updated.data).toMatchObject({
      id: rule.id,
      userId: user.id,
      name: 'Rules CRUD Updated',
      isActive: false,
      condition: updatedCondition,
      minInterval: 120,
    });
    expect(updated.data.ruleActions).toEqual([
      {
        ruleId: rule.id,
        executionOrder: 0,
        actionType: RuleActionTypeEnum.NONE,
        subCondition: null,
        actionConfig: null,
      },
    ]);

    await waitForRedisKey(RedisKey.ruleMetadata(rule.id), 0);
    // delete rule
    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteResponse.body as SuccessResponse).toEqual({ success: true });

    const deletedGetResponse = await api()
      .get(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${userLogin.accessToken}`);
    expect(deletedGetResponse.statusCode).toBe(404);
    expect((deletedGetResponse.body as ErrorResponse).message).toBe(ExceptionMessages.RULE_NOT_FOUND);
  });

  it('blocks another user from reading, updating, or deleting a rule', async () => {
    const owner = await createOwnedDevice('rules-owner@example.com', 'Rules Owner Sensor');
    const outsider = await createUser(api(), adminAccessToken, {
      email: 'rules-outsider@example.com',
      name: 'Rules Outsider',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const outsiderLogin = await login(api(), outsider.email, normalPassword);

    // create outsider rule
    const outsiderDeviceResponse = await api()
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({ name: 'Rules Outsider Sensor' });
    expect(outsiderDeviceResponse.statusCode).toBe(201);
    const outsiderDevice = (outsiderDeviceResponse.body as { success: boolean; data: DeviceData }).data;
    createdDevices.push({ id: outsiderDevice.id, token: outsiderDevice.token });
    const rule = await createThresholdRule(
      owner.userLogin.accessToken,
      owner.device.id,
      'Rules Private Threshold',
      'rules_private_temperature',
    );

    // try to get
    const getResponse = await api()
      .get(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);
    expect(getResponse.statusCode).toBe(404);
    expect((getResponse.body as ErrorResponse).message).toBe(ExceptionMessages.RULE_NOT_FOUND);

    // try to update
    const updateResponse = await api()
      .put(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`)
      .send({
        name: 'Unauthorized Update',
        minInterval: 60,
        isActive: true,
        condition: thresholdCondition(outsiderDevice.id, 'rules_private_temperature'),
        ruleActions: [noneAction()],
      });
    expect(updateResponse.statusCode).toBe(404);
    expect((updateResponse.body as ErrorResponse).message).toBe(ExceptionMessages.RULE_NOT_FOUND);

    // try to delete
    const deleteResponse = await api()
      .delete(`/api/v1/rules/${rule.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.accessToken}`);
    expect(deleteResponse.statusCode).toBe(404);
    expect((deleteResponse.body as ErrorResponse).message).toBe(ExceptionMessages.RULE_NOT_FOUND);
  });

  it('rejects a threshold condition targeting another user device', async () => {
    const owner = await createOwnedDevice('rules-threshold-owner@example.com', 'Rules Threshold Owner Sensor');
    const outsider = await createOwnedDevice('rules-threshold-outsider@example.com', 'Rules Threshold Outsider Sensor');

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${outsider.userLogin.accessToken}`)
      .send({
        name: 'Rules Foreign Threshold',
        minInterval: 60,
        isActive: true,
        condition: thresholdCondition(owner.device.id, 'foreign_temperature'),
        ruleActions: [noneAction()],
      });

    expect(response.statusCode).toBe(404);
    expect((response.body as ErrorResponse).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);
  });

  it('rejects a telemetry SET_DATA action targeting another user device', async () => {
    const owner = await createOwnedDevice('rules-telemetry-owner@example.com', 'Rules Telemetry Owner Sensor');
    const outsider = await createOwnedDevice('rules-telemetry-outsider@example.com', 'Rules Telemetry Outsider Sensor');

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${outsider.userLogin.accessToken}`)
      .send({
        name: 'Rules Foreign Telemetry Action',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.ONCE,
          startTime: new Date(Date.now() + 60_000).toISOString(),
        },
        ruleActions: [setTelemetryAction(owner.device.id, 'foreign_telemetry', 'blocked')],
      });

    expect(response.statusCode).toBe(404);
    expect((response.body as ErrorResponse).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);
  });

  it('rejects a CLIENT attribute SET_DATA action targeting another user device', async () => {
    const owner = await createOwnedDevice('rules-attribute-owner@example.com', 'Rules Attribute Owner Sensor');
    const outsider = await createOwnedDevice('rules-attribute-outsider@example.com', 'Rules Attribute Outsider Sensor');

    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${outsider.userLogin.accessToken}`)
      .send({
        name: 'Rules Foreign Attribute Action',
        minInterval: 60,
        isActive: true,
        condition: {
          type: RuleConditionTypeEnum.ONCE,
          startTime: new Date(Date.now() + 60_000).toISOString(),
        },
        ruleActions: [
          {
            ...setTelemetryAction(owner.device.id, 'foreign_attribute', 'blocked'),
            actionConfig: {
              deviceId: owner.device.id,
              scope: AttributeScopeEnum.CLIENT,
              metricName: 'foreign_attribute',
              value: 'blocked',
            },
          },
        ],
      });

    expect(response.statusCode).toBe(404);
    expect((response.body as ErrorResponse).message).toBe(ExceptionMessages.DEVICE_NOT_FOUND);
  });

  it('rejects non-contiguous rule action execution order', async () => {
    // create invalid rule
    const { userLogin, device } = await createOwnedDevice('rules-validation@example.com', 'Rules Validation Sensor');
    const response = await api()
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({
        name: 'Rules Invalid Order',
        minInterval: 60,
        isActive: false,
        condition: thresholdCondition(device.id, 'rules_validation_temperature'),
        ruleActions: [
          {
            ...noneAction(),
            executionOrder: 1,
          },
        ],
      });

    expect(response.statusCode).toBe(400);
    expect((response.body as ErrorResponse).message).toBe(ExceptionMessages.EXECUTION_ORDER_INVALID);
  });

  it('triggers a threshold rule from telemetry and persists a RULE_TRIGGERED event', async () => {
    const { user, userLogin, device } = await createOwnedDevice('rules-trigger@example.com', 'Rules Trigger Sensor');
    const metricName = 'rules_trigger_temperature';
    let ruleId: string | undefined;

    try {
      // create threshold rule
      const rule = await createThresholdRule(userLogin.accessToken, device.id, 'Rules Trigger Threshold', metricName);
      ruleId = rule.id;

      await waitForRedisKey(RedisKey.ruleMetadata(rule.id));
      await waitForRedisKey(RedisKey.ruleThreshold(device.id, TelemetryScopeEnum.TELEMETRY, metricName));

      // save new telemetry
      const telemetryResponse = await api()
        .post(`/api/v1/telemetry/devices/${device.id}`)
        .set('Authorization', `Bearer ${userLogin.accessToken}`)
        .send({ data: { [metricName]: 31 } });
      expect(telemetryResponse.statusCode).toBe(201);
      expect(telemetryResponse.body as SuccessResponse).toEqual({ success: true });

      const [event] = await waitForDatabaseRows<RuleEventDbRow>(
        `SELECT id::text AS id, type, status, message, detail
         FROM events
         WHERE type = $1 AND detail ->> 'ruleId' = $2
         ORDER BY id DESC
         LIMIT 1`,
        [EventTypeEnum.RULE_TRIGGERED, rule.id],
      );

      expect(event).toEqual({
        id: expect.any(String) as string,
        type: EventTypeEnum.RULE_TRIGGERED,
        status: EventStatusEnum.ACTIVE,
        message: 'rule triggered',
        detail: {
          ruleId: rule.id,
          userId: user.id,
          name: 'Rules Trigger Threshold',
        },
      });
    } finally {
      if (ruleId) {
        const deleteResponse = await api()
          .delete(`/api/v1/rules/${ruleId}`)
          .set('Authorization', `Bearer ${userLogin.accessToken}`);
        expect([200, 404]).toContain(deleteResponse.statusCode);
      }
    }
  });
});

jest.setTimeout(60000);
