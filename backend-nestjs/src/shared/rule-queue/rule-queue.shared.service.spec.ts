import { AttributeService } from '@/attributes/attribute.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleActionTypeEnum, RuleConditionTypeEnum, SubConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { RuleQueueSharedService } from './rule-queue.shared.service';

// ---------------------------------------------------------------
// Module-level mocks (BullMQ Queue constructor)
// ---------------------------------------------------------------
const mockQueueConstructor = jest.fn();
jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation((name: string, opts: unknown): unknown => mockQueueConstructor(name, opts)),
}));

const mockValidateInstance = jest.fn();
jest.mock('@/shared/utils/common.util', () => ({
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

jest.mock('@/shared/utils/scope.mapper', () => ({
  telemetryToAttributeScope: jest.fn((s: string) => `ATTR_${s}`),
}));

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

describe('RuleQueueSharedService', () => {
  let service: RuleQueueSharedService;
  let module: TestingModule;

  let redisService: {
    get: jest.Mock;
    del: jest.Mock;
    redisClient: { hset: jest.Mock; hgetall: jest.Mock };
  };
  let ruleService: { getActionByRuleIdAndOrder: jest.Mock };
  let telemetryService: { compareWithValue: jest.Mock };
  let attributeService: { compareWithValue: jest.Mock };
  let eventEmitter: { emit: jest.Mock };

  let ruleQueueMock: QueueMock;
  let ruleActionQueueMock: QueueMock;

  beforeEach(async () => {
    ruleQueueMock = createQueueMock();
    ruleActionQueueMock = createQueueMock();

    mockQueueConstructor.mockImplementation((name: QueueNameEnum) => {
      if (name === QueueNameEnum.RULE) return ruleQueueMock;
      if (name === QueueNameEnum.RULE_ACTION) return ruleActionQueueMock;
      return ruleQueueMock;
    });

    redisService = {
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(undefined),
      redisClient: {
        hset: jest.fn().mockResolvedValue(undefined),
        hgetall: jest.fn().mockResolvedValue({}),
      },
    };
    ruleService = { getActionByRuleIdAndOrder: jest.fn() };
    telemetryService = { compareWithValue: jest.fn().mockResolvedValue(false) };
    attributeService = { compareWithValue: jest.fn().mockResolvedValue(false) };
    eventEmitter = { emit: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        RuleQueueSharedService,
        { provide: RedisService, useValue: redisService },
        { provide: RuleService, useValue: ruleService },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: AttributeService, useValue: attributeService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<RuleQueueSharedService>(RuleQueueSharedService);

    mockValidateInstance.mockReset().mockImplementation((_c: unknown, v: unknown) => v);
    mockPushEvent.mockReset();
    mockQueueConstructor.mockClear();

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
    it('should create 2 queues', () => {
      expect(mockQueueConstructor).toHaveBeenCalledWith(QueueNameEnum.RULE, expect.anything());
      expect(mockQueueConstructor).toHaveBeenCalledWith(QueueNameEnum.RULE_ACTION, expect.anything());
    });
  });

  describe('onModuleDestroy', () => {
    it('should close both queues', async () => {
      await service.onModuleDestroy();

      expect(ruleQueueMock.close).toHaveBeenCalled();
      expect(ruleActionQueueMock.close).toHaveBeenCalled();
    });
  });

  // =========================================================
  // id helpers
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
  // addRuleAction
  // =========================================================
  describe('addRuleAction', () => {
    const action: RuleActionType = {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: {
        deviceId: 'dev-1',
        metricName: 'temp',
        value: 1,
        scope: TelemetryScopeEnum.TELEMETRY,
      },
    } as unknown as RuleActionType;

    it('should emit RULE_TRIGGERED event when executionOrder is 0 and metadata exists', async () => {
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
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      redisService.get.mockResolvedValue(null);
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await service.addRuleAction('rule-1', 0, 3);

      expect(loggerSpy).toHaveBeenCalled();
    });

    it('should skip when subCondition THRESHOLD (telemetry) returns false', async () => {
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

      expect(telemetryService.compareWithValue).toHaveBeenCalled();
      expect(ruleActionQueueMock.add).not.toHaveBeenCalled();
    });

    it('should use attributeService when subCondition scope is not telemetry', async () => {
      const thresholdAction = {
        ...action,
        subCondition: {
          type: SubConditionTypeEnum.THRESHOLD,
          scope: 'ATTRIBUTE',
          deviceId: 'dev-1',
          metricName: 'temp',
          operator: '>',
          value: 30,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(thresholdAction);
      attributeService.compareWithValue.mockResolvedValue(true);

      await service.addRuleAction('rule-1', 1, 3);

      expect(telemetryToAttributeScope).toHaveBeenCalledWith('ATTRIBUTE');
      expect(attributeService.compareWithValue).toHaveBeenCalled();
      expect(ruleActionQueueMock.add).toHaveBeenCalled();
    });

    it('should add action job when subCondition THRESHOLD passes', async () => {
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
      const mockRule = {
        id: 'rule-1',
        condition: {
          type: RuleConditionTypeEnum.THRESHOLD,
          deviceId: 'dev-1',
          scope: TelemetryScopeEnum.TELEMETRY,
          metricName: 'temp',
        },
      } as unknown as Rule;

      await service.removeRule('rule-1', mockRule);

      expect(redisService.del).toHaveBeenCalledWith('threshold-dev-1-TELEMETRY-temp');
    });
  });

  // =========================================================
  // checkSubConditionTimeRange (private, via addRuleAction)
  // =========================================================
  describe('checkSubConditionTimeRange (via addRuleAction)', () => {
    const baseAction: RuleActionType = {
      actionType: RuleActionTypeEnum.SET_DATA,
      actionConfig: {
        deviceId: 'dev-1',
        metricName: 'temp',
        value: 1,
        scope: TelemetryScopeEnum.TELEMETRY,
      },
    } as unknown as RuleActionType;

    it('should pass when now is within range', async () => {
      const action = {
        ...baseAction,
        subCondition: {
          type: SubConditionTypeEnum.TIME_RANGE,
          from: '00:00',
          to: '23:59',
          tzOffset: 0,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).toHaveBeenCalled();
    });

    it('should skip when now is outside range', async () => {
      const strictAction = {
        ...baseAction,
        subCondition: {
          type: SubConditionTypeEnum.TIME_RANGE,
          from: '00:00',
          to: '00:01',
          tzOffset: 0,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(strictAction);

      const spy = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(12);
      const spyM = jest.spyOn(Date.prototype, 'getMinutes').mockReturnValue(0);

      await service.addRuleAction('rule-1', 1, 3);

      expect(ruleActionQueueMock.add).not.toHaveBeenCalled();

      spy.mockRestore();
      spyM.mockRestore();
    });
  });
});
