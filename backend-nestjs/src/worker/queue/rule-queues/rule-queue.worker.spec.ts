import { AttributeService } from '@/attributes/attribute.service';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { ChannelNofityEnum, QueuedActionRule, QueuedRule, RuleActionTypeEnum } from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { EmailTemplateTypeEnum } from '@/shared/email/constants/email.data';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';
import { QueueNameEnum } from '../../../queue/constants/rule-queue.data';
import { RuleQueueService } from '../../../queue/rule-queues/rule-queue.service';
import { RuleQueueWorker } from './rule-queue.worker';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
type WorkerProcessor = (job: Job<unknown>) => Promise<void>;

const mockWorkerInstances: Array<{
  name: string;
  processor: WorkerProcessor;
  on: jest.Mock;
  close: jest.Mock;
}> = [];

jest.mock('bullmq', () => ({
  Worker: jest.fn().mockImplementation((name: string, processor: WorkerProcessor) => {
    const instance = {
      name,
      processor,
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    };
    mockWorkerInstances.push(instance);
    return instance;
  }),
}));

const mockSendEmail = jest.fn();
jest.mock('@/shared/utils/email.util', () => ({
  sendEmail: (...args: unknown[]): unknown => mockSendEmail(...args),
}));

jest.mock('@/shared/configs/redis.config', () => ({
  bullMqRedisClient: { host: 'localhost', port: 6379 },
}));

describe('RuleQueueWorker', () => {
  let worker: RuleQueueWorker;
  let module: TestingModule;

  let ruleService: {
    disableRule: jest.Mock;
    getActionByRuleIdAndOrder: jest.Mock;
    getRuleById: jest.Mock;
    getRuleRecord: jest.Mock;
  };
  let ruleQueueService: {
    cleanJobName: string;
    addRuleAction: jest.Mock;
    removeRule: jest.Mock;
    getRuleJobId: jest.Mock;
  };
  let telemetryService: { saveData: jest.Mock };
  let attributeService: { saveAttribute: jest.Mock };
  let redisService: { redisClient: { scanStream: jest.Mock; hdel: jest.Mock } };
  let eventEmitter: { emit: jest.Mock };

  beforeEach(async () => {
    mockWorkerInstances.length = 0;
    ruleService = {
      disableRule: jest.fn().mockResolvedValue(undefined),
      getActionByRuleIdAndOrder: jest.fn(),
      getRuleById: jest.fn(),
      getRuleRecord: jest.fn().mockResolvedValue({}),
    };
    ruleQueueService = {
      cleanJobName: 'clean',
      addRuleAction: jest.fn().mockResolvedValue(undefined),
      removeRule: jest.fn().mockResolvedValue(undefined),
      getRuleJobId: jest.fn().mockReturnValue('rule-rule-1'),
    };
    telemetryService = { saveData: jest.fn().mockResolvedValue(undefined) };
    attributeService = { saveAttribute: jest.fn().mockResolvedValue(undefined) };
    redisService = {
      redisClient: {
        scanStream: jest.fn(),
        hdel: jest.fn().mockResolvedValue(undefined),
      },
    };
    eventEmitter = { emit: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        RuleQueueWorker,
        { provide: RuleService, useValue: ruleService },
        { provide: RuleQueueService, useValue: ruleQueueService },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: AttributeService, useValue: attributeService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: RedisService, useValue: redisService },
      ],
    }).compile();

    worker = module.get<RuleQueueWorker>(RuleQueueWorker);

    // Ensure workers are created before any test runs (so onModuleDestroy works)
    worker.onModuleInit();

    mockSendEmail.mockReset();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(worker).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should create rule worker and action worker', () => {
      jest.clearAllMocks();
      mockWorkerInstances.length = 0;

      worker.onModuleInit();

      expect(mockWorkerInstances).toHaveLength(2);
      expect(mockWorkerInstances[0].name).toBe(QueueNameEnum.RULE);
      expect(mockWorkerInstances[1].name).toBe(QueueNameEnum.RULE_ACTION);
    });
  });

  describe('onModuleDestroy', () => {
    it('should close both workers', async () => {
      await worker.onModuleDestroy();

      expect(mockWorkerInstances[0].close).toHaveBeenCalled();
      expect(mockWorkerInstances[1].close).toHaveBeenCalled();
    });
  });

  // =========================================================
  // handeRuleExecution
  // =========================================================
  describe('handeRuleExecution', () => {
    it('should disable rule when disableRuleAtRun=true then add first action', async () => {
      const job = {
        data: { ruleId: 'rule-1', totalActionNumber: 3, disableRuleAtRun: true },
      } as Job<QueuedRule>;

      await worker.handeRuleExecution(job);

      expect(ruleService.disableRule).toHaveBeenCalledWith('rule-1');
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith('rule-1', 0, 3);
    });

    it('should skip disable when disableRuleAtRun=false', async () => {
      const job = {
        data: { ruleId: 'rule-1', totalActionNumber: 3, disableRuleAtRun: false },
      } as Job<QueuedRule>;

      await worker.handeRuleExecution(job);

      expect(ruleService.disableRule).not.toHaveBeenCalled();
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith('rule-1', 0, 3);
    });
  });

  // =========================================================
  // handeRuleActionExecution — SET_DATA (TELEMETRY)
  // =========================================================
  describe('handeRuleActionExecution — SET_DATA telemetry', () => {
    it('should call telemetryService.saveData and chain next action', async () => {
      const action: RuleActionType = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: { scope: TelemetryScopeEnum.TELEMETRY, deviceId: 'dev-1', metricName: 'temp', value: 5 },
        executionOrder: 0,
        subCondition: null,
      };
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 3 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(telemetryService.saveData).toHaveBeenCalledWith('dev-1', { data: { temp: 5 } });
      expect(redisService.redisClient.hdel).toHaveBeenCalledWith('rule-rule-1', 'job-1');
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith('rule-1', 1, 3);
    });

    it('should call attributeService.saveAttribute when scope is not TELEMETRY', async () => {
      const action: RuleActionType = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: {
          scope: TelemetryScopeEnum.SHARED,
          deviceId: 'dev-1',
          metricName: 'temp',
          value: 5,
        },
        executionOrder: 0,
        subCondition: null,
      };
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 3 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(attributeService.saveAttribute).toHaveBeenCalledWith('dev-1', expect.anything(), { data: { temp: 5 } });
    });

    it('should not chain when executingActionOrder >= totalActionNumber - 1', async () => {
      const action: RuleActionType = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: { scope: TelemetryScopeEnum.TELEMETRY, deviceId: 'dev-1', metricName: 'temp', value: 5 },
        executionOrder: 0,
        subCondition: null,
      };
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 2, totalActionNumber: 3 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(ruleQueueService.addRuleAction).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // handeRuleActionExecution — NOTIFICATION
  // =========================================================
  describe('handeRuleActionExecution — NOTIFICATION', () => {
    it('should send email when channel is EMAIL', async () => {
      const action: RuleActionType = {
        actionType: RuleActionTypeEnum.NOTIFICATION,
        actionConfig: { channel: ChannelNofityEnum.EMAIL, content: 'hello', target: 'a@b.com' },
        executionOrder: 0,
        subCondition: null,
      };
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      ruleService.getRuleById.mockResolvedValue({ id: 'rule-1', name: 'Rule X' });

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 1 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(mockSendEmail).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({
          to: 'a@b.com',
          templateType: EmailTemplateTypeEnum.THRESHOLD_WARNING,
        }),
      );
    });

    it('should log error when parent rule missing', async () => {
      const action: RuleActionType = {
        actionType: RuleActionTypeEnum.NOTIFICATION,
        actionConfig: { channel: ChannelNofityEnum.EMAIL, content: 'hello', target: 'a@b.com' },
        executionOrder: 0,
        subCondition: null,
      };
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      ruleService.getRuleById.mockResolvedValue(null);
      const loggerSpy = jest
        .spyOn((worker as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 1 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(loggerSpy).toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // cleanRules (via processor)
  // =========================================================
  describe('cleanRules (via processor)', () => {
    it('should remove orphan ruleIds not in DB', async () => {
      const stream = {
        on: jest.fn(),
      };
      stream.on.mockImplementation((event: string, cb: (...args: unknown[]) => void) => {
        if (event === 'data') cb(['rule:meta:r1', 'rule:meta:r2']);
        if (event === 'end') cb();
        return stream;
      });
      redisService.redisClient.scanStream.mockReturnValue(stream);
      ruleService.getRuleRecord.mockResolvedValue({ r1: true });

      const ruleProcessor = mockWorkerInstances[0].processor;
      await ruleProcessor({ id: 'clean', name: 'clean', data: null } as unknown as Job<unknown>);

      expect(ruleQueueService.removeRule).toHaveBeenCalledWith('r2');
      expect(ruleQueueService.removeRule).not.toHaveBeenCalledWith('r1');
    });
  });
});
