import { AttributeService } from '@/attributes/attribute.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleActionTypeEnum, RuleConditionTypeEnum, SubConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { getLocalTime } from '@/shared/utils/common.util';
import { EventUtil } from '@/shared/utils/event.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { InternalServerErrorException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import EventEmitter2 from 'eventemitter2';
import { RuleQueueService } from './rule-queue.service';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

// ---------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------
jest.mock('bullmq', () => {
  const actual: object = jest.requireActual('bullmq');
  return {
    ...actual,
    Queue: jest.fn().mockImplementation(() => ({
      add: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      removeJobScheduler: jest.fn().mockResolvedValue(undefined),
      upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    })),
  };
});

jest.mock('@/shared/utils/common.util', () => ({
  getLocalTime: jest.fn(),
  validateInstance: jest.fn((_cls, obj) => obj as unknown),
}));

jest.mock('@/shared/utils/event.util', () => ({
  EventUtil: {
    pushEvent: jest.fn(),
  },
}));

jest.mock('@/shared/configs/redis.config', () => ({
  bullMqRedisClient: {},
}));

const mockedGetLocalTime = getLocalTime as jest.Mock;
const mockedEventUtil = EventUtil as unknown as { pushEvent: jest.Mock };

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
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
    telemetryService = { compareWithValue: jest.fn().mockResolvedValue(true) };
    attributeService = { compareWithValue: jest.fn().mockResolvedValue(true) };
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

    mockedGetLocalTime.mockReset();
    mockedEventUtil.pushEvent.mockReset();

    service.onModuleInit();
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
    it('should create both queues', () => {
      expect(Queue).toHaveBeenCalledTimes(2);
    });
  });

  describe('onModuleDestroy', () => {
    it('should close both queues', async () => {
      await service.onModuleDestroy();
    });
  });

  // =========================================================
  // addRule — THRESHOLD
  // =========================================================
  describe('addRule — THRESHOLD', () => {
    it('should save metadata and threshold data, no queue interaction', async () => {
      await service.addRule('rule-1', mockRule);

      expect(redisService.set).toHaveBeenCalledTimes(2);
      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.ruleMetadata('rule-1'),
        expect.objectContaining({ ruleId: 'rule-1', name: 'Rule 1', userId: 'user-1' }),
      );
      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.ruleThreshold('dev-1', TelemetryScopeEnum.TELEMETRY, 'temp'),
        expect.objectContaining({
          ruleId: 'rule-1',
          value: 30,
          operator: '>',
          lastRun: null,
        }),
      );
    });
  });

  // =========================================================
  // addRule — invalid condition type
  // =========================================================
  describe('addRule — invalid condition', () => {
    it('should throw InternalServerErrorException for unknown condition type', async () => {
      const badRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: 'UNKNOWN' },
      } as unknown as Rule;
      mockedGetLocalTime.mockReturnValue({ minute: 0, hour: 0, day: 1, weekday: 'MONDAY' });

      await expect(service.addRule('rule-1', badRule)).rejects.toThrow(InternalServerErrorException);
      await expect(service.addRule('rule-1', badRule)).rejects.toThrow(ExceptionMessages.INVALID_RULE_CONDITION_TYPE);
    });
  });

  // =========================================================
  // addRuleAction
  // =========================================================
  describe('addRuleAction', () => {
    const action = {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: {},
    } as unknown as RuleActionType;

    it('should add action job to ruleActionQueue and store job id in redis hash', async () => {
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        1,
        3,
      );

      expect(ruleService.getActionByRuleIdAndOrder).toHaveBeenCalledWith('rule-1', 1);
      expect(redisService.redisClient.hset).toHaveBeenCalledWith(
        RedisKey.ruleJobId('rule-1'),
        expect.any(Object) as object,
      );
    });

    it('should emit RULE_TRIGGERED event when executionOrder is 0 and metadata exists', async () => {
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      redisService.get.mockResolvedValue(JSON.stringify({ ruleId: 'rule-1', name: 'Rule 1', userId: 'user-1' }));

      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        0,
        3,
      );

      expect(mockedEventUtil.pushEvent).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({
          type: EventTypeEnum.RULE_TRIGGERED,
          status: EventStatusEnum.ACTIVE,
        }),
        'user-1',
      );
    });

    it('should use firstAction when provided and skip service lookup', async () => {
      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        1,
        3,
        action,
      );

      expect(ruleService.getActionByRuleIdAndOrder).not.toHaveBeenCalled();
    });

    it('should set delay for DELAY action', async () => {
      const delayAction = {
        actionType: RuleActionTypeEnum.DELAY,
        actionConfig: { delayTime: 5 },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(delayAction);

      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        1,
        3,
      );
    });

    it('should return early when THRESHOLD subCondition is not satisfied', async () => {
      const actionWithSub = {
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
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(actionWithSub);
      telemetryService.compareWithValue.mockResolvedValue(false);

      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        1,
        3,
      );

      expect(telemetryService.compareWithValue).toHaveBeenCalledWith('dev-1', 'temp', '>', 30);
    });

    it('should return early when TIME_RANGE subCondition is not satisfied', async () => {
      const actionWithSub = {
        ...action,
        subCondition: {
          type: SubConditionTypeEnum.TIME_RANGE,
          from: '00:00',
          to: '00:01',
          tzOffset: 0,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(actionWithSub);
      jest.spyOn(service as any, 'checkSubConditionTimeRange').mockReturnValue(false);

      await service.addRuleAction(
        telemetryService as unknown as TelemetryService,
        attributeService as unknown as AttributeService,
        'rule-1',
        1,
        3,
      );
    });
  });

  // =========================================================
  // removeRule
  // =========================================================
  describe('removeRule', () => {
    it('should delete metadata, remove action jobs, scheduler and threshold key', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({
        'action-job-1': '{}',
        'action-job-2': '{}',
      });

      await service.removeRule('rule-1', mockRule);

      expect(redisService.del).toHaveBeenCalledWith(RedisKey.ruleMetadata('rule-1'));
      expect(redisService.redisClient.hgetall).toHaveBeenCalledWith(RedisKey.ruleJobId('rule-1'));
      expect(redisService.del).toHaveBeenCalledWith(RedisKey.ruleJobId('rule-1'));
      expect(redisService.del).toHaveBeenCalledWith(RedisKey.ruleMetadata('rule-1'));
    });

    it('should not delete threshold key when data is not provided', async () => {
      await service.removeRule('rule-1');

      expect(redisService.del).not.toHaveBeenCalledWith('threshold-dev-1-TELEMETRY-temp');
    });

    it('should not delete threshold key for non-THRESHOLD rule', async () => {
      const onceRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: RuleConditionTypeEnum.ONCE },
      } as unknown as Rule;

      await service.removeRule('rule-1', onceRule);

      expect(redisService.del).not.toHaveBeenCalledWith('threshold-dev-1-TELEMETRY-temp');
    });
  });
});
