import { AttributeService } from '@/attributes/attribute.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleActionTypeEnum, RuleConditionTypeEnum, SubConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { QueueNameEnum } from '../constants/rule-queue.data';
import { RuleQueueService } from './rule-queue.service';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockQueueConstructor = jest.fn();
jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation((name: string, opts: unknown): unknown => mockQueueConstructor(name, opts)),
}));

const mockSet = jest.fn();
const mockGet = jest.fn();

const mockGetLocalTime = jest.fn();
const mockValidateInstance = jest.fn();
jest.mock('@/shared/utils/common.util', () => ({
  getLocalTime: (...args: unknown[]): unknown => mockGetLocalTime(...args),
  validateInstance: (...args: unknown[]): unknown => mockValidateInstance(...args),
}));

const mockPushEvent = jest.fn();
jest.mock('@/shared/utils/event.util', () => ({
  EventUtil: {
    pushEvent: (...args: unknown[]): unknown => mockPushEvent(...args),
  },
}));

jest.mock('@/shared/configs/redis.config', () => ({
  bullMqRedisClient: { host: 'localhost', port: 6379 },
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type QueueMock = {
  upsertJobScheduler: jest.Mock;
  add: jest.Mock;
  remove: jest.Mock;
  removeJobScheduler: jest.Mock;
  close: jest.Mock;
};

function createQueueMock(): QueueMock {
  return {
    upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    add: jest.fn().mockResolvedValue(undefined),
    remove: jest.fn().mockResolvedValue(undefined),
    removeJobScheduler: jest.fn().mockResolvedValue(undefined),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

describe('RuleQueueService', () => {
  let service: RuleQueueService;
  let module: TestingModule;

  let redisService: {
    set: jest.Mock;
    get: jest.Mock;
    del: jest.Mock;
    redisClient: { hset: jest.Mock; hgetall: jest.Mock };
  };
  let ruleService: {
    getTotalActionNumber: jest.Mock;
    getActionByRuleIdAndOrder: jest.Mock;
  };
  let telemetryService: { compareWithValue: jest.Mock };
  let attributeService: { compareWithValue: jest.Mock };
  let eventEmitter: { emit: jest.Mock };

  let ruleQueueMock: QueueMock;
  let ruleActionQueueMock: QueueMock;

  const mockRule = {
    id: 'rule-1',
    name: 'Rule 1',
    userId: 'user-1',
    minInterval: 60,
    condition: {
      type: RuleConditionTypeEnum.THRESHOLD,
      deviceId: 'dev-1',
      scope: TelemetryScopeEnum.TELEMETRY,
      metricName: 'temp',
      value: 30,
      operator: '>' as const,
      startTime: new Date(Date.now() + 86_400_000).toISOString(),
      timeZone: 'UTC',
      days: [],
    },
  } as unknown as Rule;

  beforeEach(async () => {
    ruleQueueMock = createQueueMock();
    ruleActionQueueMock = createQueueMock();
    let callCount = 0;
    mockQueueConstructor.mockImplementation((name: QueueNameEnum) => {
      if (name === QueueNameEnum.RULE) return ruleQueueMock;
      if (name === QueueNameEnum.RULE_ACTION) return ruleActionQueueMock;
      return callCount++ === 0 ? ruleQueueMock : ruleActionQueueMock;
    });

    redisService = {
      set: jest.fn().mockResolvedValue(undefined),
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(undefined),
      redisClient: {
        hset: jest.fn().mockResolvedValue(undefined),
        hgetall: jest.fn().mockResolvedValue({}),
      },
    };
    ruleService = {
      getTotalActionNumber: jest.fn().mockResolvedValue(3),
      getActionByRuleIdAndOrder: jest.fn(),
    };
    telemetryService = { compareWithValue: jest.fn().mockResolvedValue(false) };
    attributeService = { compareWithValue: jest.fn().mockResolvedValue(false) };
    eventEmitter = { emit: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        RuleQueueService,
        { provide: RedisService, useValue: redisService },
        { provide: RuleService, useValue: ruleService },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: AttributeService, useValue: attributeService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<RuleQueueService>(RuleQueueService);

    mockGetLocalTime.mockReset();
    mockValidateInstance.mockReset().mockImplementation((_c: unknown, v: unknown) => v);
    mockPushEvent.mockReset();
    mockSet.mockReset();
    mockGet.mockReset();
    await service.onModuleInit();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should create 2 queues and schedule clean job', async () => {
      await service.onModuleInit();

      expect(mockQueueConstructor).toHaveBeenCalledWith(QueueNameEnum.RULE, expect.anything());
      expect(mockQueueConstructor).toHaveBeenCalledWith(QueueNameEnum.RULE_ACTION, expect.anything());
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        'clean',
        { pattern: '0 2 * * *', tz: 'UTC' },
        expect.objectContaining({ name: 'clean' }),
      );
    });
  });

  describe('onModuleDestroy', () => {
    it('should close both queues', async () => {
      await service.onModuleInit();
      await service.onModuleDestroy();

      expect(ruleQueueMock.close).toHaveBeenCalled();
      expect(ruleActionQueueMock.close).toHaveBeenCalled();
    });
  });

  // =========================================================
  // helpers
  // =========================================================
  describe('id helpers', () => {
    it('getRuleJobId should prefix rule-', () => {
      expect(service.getRuleJobId('r1')).toBe('rule-r1');
    });
    it('getScheduleJobId should prefix rule-schedule-', () => {
      expect(service.getScheduleJobId('r1')).toBe('rule-schedule-r1');
    });
    it('getMetaDataKey should prefix rule:meta:', () => {
      expect(service.getMetaDataKey('r1')).toBe('rule:meta:r1');
    });
    it('genRuleActionJobId should generate unique id with 8-char suffix', () => {
      const id = service.genRuleActionJobId('r1');
      expect(id).toMatch(/^rule-action-r1-[a-f0-9]{8}$/);
    });
  });

  // =========================================================
  // addRule — THRESHOLD
  // =========================================================
  describe('addRule — THRESHOLD', () => {
    it('should save metadata and threshold data, no queue interaction', async () => {
      await service.onModuleInit();
      await service.addRule('rule-1', mockRule);

      expect(redisService.set).toHaveBeenCalledTimes(2);
      expect(redisService.set).toHaveBeenCalledWith('rule:meta:rule-1', expect.objectContaining({ ruleId: 'rule-1' }));
      expect(redisService.set).toHaveBeenCalledWith(
        'threshold-dev-1-TELEMETRY-temp',
        expect.objectContaining({ ruleId: 'rule-1', value: 30, operator: '>' }),
      );
      expect(ruleQueueMock.add).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // addRule — ONCE
  // =========================================================
  describe('addRule — ONCE', () => {
    it('should add delayed job with disableRuleAtRun=true', async () => {
      await service.onModuleInit();
      const onceRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: RuleConditionTypeEnum.ONCE },
      } as unknown as Rule;

      await service.addRule('rule-1', onceRule);

      expect(ruleQueueMock.add).toHaveBeenCalledWith(
        'rule-rule-1',
        expect.objectContaining({ ruleId: 'rule-1', disableRuleAtRun: true, totalActionNumber: 3 }),
        expect.objectContaining({ jobId: 'rule-rule-1' }),
      );
    });
  });

  // =========================================================
  // addRule — SCHEDULE_DAILY
  // =========================================================
  describe('addRule — SCHEDULE_DAILY', () => {
    it('should upsert job scheduler with cron pattern', async () => {
      await service.onModuleInit();
      const dailyRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: RuleConditionTypeEnum.SCHEDULE_DAILY },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 30, hour: 9, day: 1, weekday: 'MONDAY' });

      await service.addRule('rule-1', dailyRule);

      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        'rule-schedule-rule-1',
        expect.objectContaining({ pattern: '30 9 * * *' }),
        expect.anything(),
      );
    });
  });

  // =========================================================
  // addRule — SCHEDULE_WEEKLY
  // =========================================================
  describe('addRule — SCHEDULE_WEEKLY', () => {
    it('should add immediate job when current weekday not in schedule days', async () => {
      await service.onModuleInit();
      const weeklyRule = {
        ...mockRule,
        condition: {
          ...mockRule.condition,
          type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
          days: ['MONDAY'],
        },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 9, day: 1, weekday: 'WEDNESDAY' });

      await service.addRule('rule-1', weeklyRule);

      expect(ruleQueueMock.add).toHaveBeenCalled(); // immediate run
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalled();
    });

    it('should skip immediate job when current weekday is in schedule', async () => {
      await service.onModuleInit();
      const weeklyRule = {
        ...mockRule,
        condition: {
          ...mockRule.condition,
          type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
          days: ['MONDAY'],
        },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 9, day: 1, weekday: 'MONDAY' });

      await service.addRule('rule-1', weeklyRule);

      expect(ruleQueueMock.add).not.toHaveBeenCalled();
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalled();
    });
  });

  // =========================================================
  // addRule — invalid condition type
  // =========================================================
  describe('addRule — invalid condition', () => {
    it('should throw for unknown condition type', async () => {
      await service.onModuleInit();
      const badRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: 'UNKNOWN' },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 0, day: 1, weekday: 'MONDAY' });

      await expect(service.addRule('rule-1', badRule)).rejects.toThrow(ExceptionMessages.INVALID_RULE_CONDITION_TYPE);
    });
  });

  // =========================================================
  // addRuleAction
  // =========================================================
  describe('addRuleAction', () => {
    const action: RuleActionType = {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: { deviceId: 'dev-1', metricName: 'temp', value: 1, scope: TelemetryScopeEnum.TELEMETRY },
    } as unknown as RuleActionType;

    it('should emit RULE_TRIGGERED event when executionOrder is 0 and metadata exists', async () => {
      await service.onModuleInit();
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      redisService.get.mockResolvedValue(JSON.stringify({ ruleId: 'rule-1', name: 'n', userId: 'u-1' }));

      await service.addRuleAction('rule-1', 0, 3);

      expect(mockPushEvent).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({
          type: EventTypeEnum.RULE_TRIGGERED,
          status: EventStatusEnum.ACTIVE,
        }),
        'u-1',
      );
    });

    it('should log error when metadata is null', async () => {
      await service.onModuleInit();
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      redisService.get.mockResolvedValue(null);
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await service.addRuleAction('rule-1', 0, 3);

      expect(loggerSpy).toHaveBeenCalled();
    });

    it('should skip when subCondition THRESHOLD (telemetry) returns false', async () => {
      await service.onModuleInit();
      const thresholdAction = {
        ...action,
        subCondition: {
          type: SubConditionTypeEnum.THRESHOLD,
          scope: TelemetryScopeEnum.TELEMETRY,
          deviceId: 'dev-1',
          metricName: 'temp',
          operator: '>',
          value: 30,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(thresholdAction);
      telemetryService.compareWithValue.mockResolvedValue(false);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).not.toHaveBeenCalled();
    });

    it('should add action job when subCondition THRESHOLD passes', async () => {
      await service.onModuleInit();
      const thresholdAction = {
        ...action,
        subCondition: {
          type: SubConditionTypeEnum.THRESHOLD,
          scope: TelemetryScopeEnum.TELEMETRY,
          deviceId: 'dev-1',
          metricName: 'temp',
          operator: '>',
          value: 30,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(thresholdAction);
      telemetryService.compareWithValue.mockResolvedValue(true);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).toHaveBeenCalled();
      expect(redisService.redisClient.hset).toHaveBeenCalled();
    });

    it('should apply delay when actionType is DELAY', async () => {
      await service.onModuleInit();
      const delayAction = {
        actionType: RuleActionTypeEnum.DELAY,
        actionConfig: { delayTime: 5 },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(delayAction);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).toHaveBeenCalledWith(
        QueueNameEnum.RULE_ACTION,
        expect.anything(),
        expect.objectContaining({ delay: 5000 }),
      );
    });
  });

  // =========================================================
  // removeRule
  // =========================================================
  describe('removeRule', () => {
    it('should delete metadata, remove jobs, remove scheduler', async () => {
      await service.onModuleInit();
      redisService.redisClient.hgetall.mockResolvedValue({ 'job-1': 't1', 'job-2': 't2' });

      await service.removeRule('rule-1');

      expect(redisService.del).toHaveBeenCalledWith('rule:meta:rule-1');
      expect(ruleQueueMock.remove).toHaveBeenCalledWith('job-1');
      expect(ruleQueueMock.remove).toHaveBeenCalledWith('job-2');
      expect(ruleQueueMock.remove).toHaveBeenCalledWith('rule-rule-1');
      expect(ruleQueueMock.removeJobScheduler).toHaveBeenCalledWith('rule-schedule-rule-1');
      expect(redisService.del).toHaveBeenCalledWith('rule-rule-1');
    });

    it('should delete threshold key when data is THRESHOLD', async () => {
      await service.onModuleInit();

      await service.removeRule('rule-1', mockRule);

      expect(redisService.del).toHaveBeenCalledWith('threshold-dev-1-TELEMETRY-temp');
    });
  });

  // =========================================================
  // checkSubConditionTimeRange (private, via addRuleAction)
  // =========================================================
  describe('checkSubConditionTimeRange (via addRuleAction)', () => {
    const action: RuleActionType = {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: { deviceId: 'dev-1', metricName: 'temp', value: 1, scope: TelemetryScopeEnum.TELEMETRY },
      subCondition: { type: SubConditionTypeEnum.TIME_RANGE, from: '00:00', to: '23:59', tzOffset: 0 },
    } as unknown as RuleActionType;

    it('should pass when now is within range', async () => {
      await service.onModuleInit();
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).toHaveBeenCalled();
    });

    it('should skip when now is outside range', async () => {
      await service.onModuleInit();
      const strictAction = {
        ...action,
        subCondition: { type: SubConditionTypeEnum.TIME_RANGE, from: '00:00', to: '00:01', tzOffset: 0 },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(strictAction);

      // Mock current time outside range
      const spy = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(12);
      const spyM = jest.spyOn(Date.prototype, 'getMinutes').mockReturnValue(0);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).not.toHaveBeenCalled();

      spy.mockRestore();
      spyM.mockRestore();
    });
  });
});
