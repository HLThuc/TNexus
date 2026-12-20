import { DeviceData } from '@/devices/constants/device.data';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RuleActionTypeEnum, RuleConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum } from '@/users/constants/user.data';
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

// TOOD: implement more test

jest.setTimeout(60000);
