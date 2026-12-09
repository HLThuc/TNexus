import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleConditionTypeEnum } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RuleQueueSharedService } from '@/shared/rule-queue/rule-queue.shared.service';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { Test, TestingModule } from '@nestjs/testing';
import { RuleQueueService } from './rule-queue.service';

// ---------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------
const mockGetLocalTime = jest.fn();
jest.mock('@/shared/utils/common.util', () => ({
  getLocalTime: (...args: unknown[]): unknown => mockGetLocalTime(...args),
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

describe('RuleQueueService', () => {
  let service: RuleQueueService;
  let module: TestingModule;

  let redisService: { set: jest.Mock };
  let ruleService: { getTotalActionNumber: jest.Mock };
  let sharedService: {
    getRuleQueue: QueueMock;
    getRuleActionQueue: QueueMock;
    getRuleJobId: jest.Mock;
    getScheduleJobId: jest.Mock;
    getMetaDataKey: jest.Mock;
    addRuleAction: jest.Mock;
    removeRule: jest.Mock;
  };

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
      scope: 'TELEMETRY',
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

    redisService = { set: jest.fn().mockResolvedValue(undefined) };
    ruleService = { getTotalActionNumber: jest.fn().mockResolvedValue(3) };
    sharedService = {
      getRuleQueue: ruleQueueMock,
      getRuleActionQueue: ruleActionQueueMock,
      getRuleJobId: jest.fn((ruleId: string) => `rule-${ruleId}`),
      getScheduleJobId: jest.fn((ruleId: string) => `rule-schedule-${ruleId}`),
      getMetaDataKey: jest.fn((ruleId: string) => `rule:meta:${ruleId}`),
      addRuleAction: jest.fn().mockResolvedValue(undefined),
      removeRule: jest.fn().mockResolvedValue(undefined),
    };

    module = await Test.createTestingModule({
      providers: [
        RuleQueueService,
        { provide: RedisService, useValue: redisService },
        { provide: RuleService, useValue: ruleService },
        { provide: RuleQueueSharedService, useValue: sharedService },
      ],
    }).compile();

    service = module.get<RuleQueueService>(RuleQueueService);

    mockGetLocalTime.mockReset();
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
    it('should take queues from shared service (no queue creation, no clean job)', () => {
      expect(sharedService.getRuleQueue).toHaveProperty('add');
      expect(sharedService.getRuleActionQueue).toHaveProperty('add');
      expect(ruleQueueMock.upsertJobScheduler).not.toHaveBeenCalled();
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
  // addRule — THRESHOLD
  // =========================================================
  describe('addRule — THRESHOLD', () => {
    it('should save metadata and threshold data, no queue interaction', async () => {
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
      const onceRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: RuleConditionTypeEnum.ONCE },
      } as unknown as Rule;

      await service.addRule('rule-1', onceRule);

      expect(ruleQueueMock.add).toHaveBeenCalledWith(
        RedisKey.ruleJobId('rule-1'),
        expect.objectContaining({
          ruleId: 'rule-1',
          disableRuleAtRun: true,
          totalActionNumber: 3,
        }),
        expect.objectContaining({ jobId: RedisKey.ruleJobId('rule-1') }),
      );
    });
  });

  // =========================================================
  // addRule — SCHEDULE_DAILY
  // =========================================================
  describe('addRule — SCHEDULE_DAILY', () => {
    it('should upsert job scheduler with cron pattern', async () => {
      const dailyRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: RuleConditionTypeEnum.SCHEDULE_DAILY },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 30, hour: 9, day: 1, weekday: 'MONDAY' });

      await service.addRule('rule-1', dailyRule);

      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        RedisKey.ruleScheduleJobId('rule-1'),
        expect.objectContaining({ pattern: '30 9 * * *', tz: 'UTC' }),
        expect.anything(),
      );
    });
  });

  // =========================================================
  // addRule — SCHEDULE_WEEKLY
  // =========================================================
  describe('addRule — SCHEDULE_WEEKLY', () => {
    it('should add immediate job when current weekday not in schedule days', async () => {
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
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        RedisKey.ruleScheduleJobId('rule-1'),
        expect.objectContaining({ pattern: '0 9 * * 1' }), // WEEKDAY_MAP['MONDAY'] === '1'
        expect.anything(),
      );
    });

    it('should skip immediate job when current weekday is in schedule', async () => {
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
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        RedisKey.ruleScheduleJobId('rule-1'),
        expect.objectContaining({ pattern: '0 9 * * 1' }), // WEEKDAY_MAP['MONDAY'] === '1'
        expect.anything(),
      );
    });
  });

  // =========================================================
  // addRule — SCHEDULE_MONTHLY
  // =========================================================
  describe('addRule — SCHEDULE_MONTHLY', () => {
    it('should add immediate job when current day not in schedule days', async () => {
      const monthlyRule = {
        ...mockRule,
        condition: {
          ...mockRule.condition,
          type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
          days: [1, 15],
        },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 9, day: 10, weekday: 'WEDNESDAY' });

      await service.addRule('rule-1', monthlyRule);

      expect(ruleQueueMock.add).toHaveBeenCalled();
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalledWith(
        RedisKey.ruleScheduleJobId('rule-1'),
        expect.objectContaining({ pattern: '0 9 1,15 * *' }),
        expect.anything(),
      );
    });

    it('should skip immediate job when current day is in schedule days', async () => {
      const monthlyRule = {
        ...mockRule,
        condition: {
          ...mockRule.condition,
          type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
          days: [1, 15],
        },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 9, day: 15, weekday: 'WEDNESDAY' });

      await service.addRule('rule-1', monthlyRule);

      expect(ruleQueueMock.add).not.toHaveBeenCalled();
      expect(ruleQueueMock.upsertJobScheduler).toHaveBeenCalled();
    });
  });

  // =========================================================
  // addRule — invalid condition type
  // =========================================================
  describe('addRule — invalid condition', () => {
    it('should throw for unknown condition type', async () => {
      const badRule = {
        ...mockRule,
        condition: { ...mockRule.condition, type: 'UNKNOWN' },
      } as unknown as Rule;
      mockGetLocalTime.mockReturnValue({ minute: 0, hour: 0, day: 1, weekday: 'MONDAY' });

      await expect(service.addRule('rule-1', badRule)).rejects.toThrow(ExceptionMessages.INVALID_RULE_CONDITION_TYPE);
    });
  });

  // =========================================================
  // addRuleAction / removeRule — delegate to shared service
  // =========================================================
  describe('addRuleAction', () => {
    it('should delegate to shared service with all args', async () => {
      const action = { actionType: 'SET_DATA' } as unknown as RuleActionType;

      await service.addRuleAction('rule-1', 2, 5, action);

      expect(sharedService.addRuleAction).toHaveBeenCalledWith('rule-1', 2, 5, action);
    });
  });

  describe('removeRule', () => {
    it('should delegate to shared service', async () => {
      await service.removeRule('rule-1', mockRule);

      expect(sharedService.removeRule).toHaveBeenCalledWith('rule-1', mockRule);
    });
  });
});
