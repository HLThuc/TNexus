import { AttributeService } from '@/attributes/attribute.service';
import { RuleQueueService } from '@/queue/rule-queues/rule-queue.service';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { ChannelNofityEnum, QueuedActionRule, QueuedRule, RuleActionTypeEnum } from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { EmailTemplateTypeEnum } from '@/shared/email/constants/email.data';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';
import { QueueNameEnum } from '../../../queue/constants/rule-queue.data';
import { RuleQueueWorker } from './rule-queue.worker';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
type WorkerProcessor = (job: Job<unknown>) => Promise<void>;

type FailedHandler = (job: { id: string } | undefined, err: Error) => void;

type WorkerMock = {
  name: string;
  processor: WorkerProcessor;
  on: jest.Mock<void, [string, FailedHandler]>;
  close: jest.Mock<Promise<void>, []>;
};

const mockWorkerInstances: WorkerMock[] = [];

jest.mock('bullmq', () => ({
  Worker: jest.fn().mockImplementation((name: string, processor: WorkerProcessor) => {
    const instance: WorkerMock = {
      name,
      processor,
      on: jest.fn<void, [string, FailedHandler]>(),
      close: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
    };
    mockWorkerInstances.push(instance);
    return instance;
  }),
}));

const mockSendEmail = jest.fn();
jest.mock('@/shared/email/email.util', () => ({
  sendEmail: (...args: unknown[]): unknown => mockSendEmail(...args),
}));

jest.mock('@/shared/configs/redis.config', () => ({
  bullMqRedisClient: { host: 'localhost', port: 6379 },
}));

jest.mock('@/shared/utils/scope.mapper', () => ({
  telemetryToAttributeScope: jest.fn((s: string) => `ATTR_${s}`),
}));

// Mock global fetch
const mockFetch = jest.fn();
global.fetch = mockFetch;

// ---------------------------------------------------------------
// Scan stream helper (typed, no `any`)
// ---------------------------------------------------------------
type ScanStreamListener = (payload: string[] | Error) => void;

type ScanStreamMock = {
  on: jest.Mock<ScanStreamMock, [string, ScanStreamListener]>;
};

type ScanStreamController = {
  stream: ScanStreamMock;
  emitData: (keys: string[]) => void;
  emitEnd: () => void;
  emitError: (err: Error) => void;
};

function createScanStreamMock(): ScanStreamController {
  const listeners: Record<string, ScanStreamListener[]> = {};

  const stream: ScanStreamMock = {
    on: jest.fn<ScanStreamMock, [string, ScanStreamListener]>((event, cb) => {
      (listeners[event] ??= []).push(cb);
      return stream;
    }),
  };

  return {
    stream,
    emitData: (keys: string[]) => {
      (listeners['data'] ?? []).forEach((cb) => {
        cb(keys);
      });
    },
    emitEnd: () => {
      (listeners['end'] ?? []).forEach((cb) => {
        cb([]);
      });
    },
    emitError: (err: Error) => {
      (listeners['error'] ?? []).forEach((cb) => {
        cb(err);
      });
    },
  };
}

// ---------------------------------------------------------------
// Helpers for typed mock.calls
// ---------------------------------------------------------------
function getWorkerByName(name: string): WorkerMock {
  const found = mockWorkerInstances.find((w) => w.name === name);
  if (!found) throw new Error(`Worker ${name} was not created`);
  return found;
}

function getSendEmailCall(): {
  emitter: { emit: jest.Mock };
  emailData: {
    to: string;
    subject: string;
    templateType: EmailTemplateTypeEnum;
  };
} {
  const call = mockSendEmail.mock.calls[0] as unknown[] | undefined;
  if (!call) throw new Error('sendEmail was not called');
  const [emitter, emailData] = call as [
    { emit: jest.Mock },
    { to: string; subject: string; templateType: EmailTemplateTypeEnum },
  ];
  return { emitter, emailData };
}

// ---------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------
describe('RuleQueueWorker', () => {
  let worker: RuleQueueWorker;
  let module: TestingModule;

  let ruleService: {
    disableRule: jest.Mock<Promise<void>, [string]>;
    getActionByRuleIdAndOrder: jest.Mock<Promise<unknown>, [string, number]>;
    getRuleById: jest.Mock<Promise<unknown>, [string]>;
    getRuleRecord: jest.Mock<Promise<Record<string, boolean>>, []>;
  };
  let ruleQueueService: {
    addRuleAction: jest.Mock<Promise<void>, [unknown, unknown, string, number, number]>;
    removeRule: jest.Mock<Promise<void>, [string]>;
    getRuleJobId: jest.Mock<string, [string]>;
  };
  let redisService: {
    redisClient: {
      scanStream: jest.Mock<ScanStreamMock, [unknown?]>;
      hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
    };
  };
  let telemetryService: Record<string, unknown>;
  let attributeService: Record<string, unknown>;
  let eventEmitter: { emit: jest.Mock<void, [string, unknown]> };

  const buildFetchOk = (): Response =>
    ({
      ok: true,
      status: 200,
      text: jest.fn<Promise<string>, []>().mockResolvedValue(''),
    }) as unknown as Response;

  beforeEach(async () => {
    mockWorkerInstances.length = 0;
    mockFetch.mockReset().mockResolvedValue(buildFetchOk());
    mockSendEmail.mockReset();

    ruleService = {
      disableRule: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
      getActionByRuleIdAndOrder: jest.fn<Promise<unknown>, [string, number]>(),
      getRuleById: jest.fn<Promise<unknown>, [string]>(),
      getRuleRecord: jest.fn<Promise<Record<string, boolean>>, []>().mockResolvedValue({}),
    };
    ruleQueueService = {
      addRuleAction: jest.fn<Promise<void>, [unknown, unknown, string, number, number]>().mockResolvedValue(undefined),
      removeRule: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
      getRuleJobId: jest.fn<string, [string]>().mockReturnValue('rule-rule-1'),
    };
    redisService = {
      redisClient: {
        scanStream: jest.fn<ScanStreamMock, [unknown?]>(),
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>().mockResolvedValue(undefined),
      },
    };
    telemetryService = {};
    attributeService = {};
    eventEmitter = { emit: jest.fn<void, [string, unknown]>() };

    module = await Test.createTestingModule({
      providers: [
        RuleQueueWorker,
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: RedisService, useValue: redisService },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: AttributeService, useValue: attributeService },
        { provide: RuleQueueService, useValue: ruleQueueService },
        { provide: RuleService, useValue: ruleService },
      ],
    }).compile();

    worker = module.get<RuleQueueWorker>(RuleQueueWorker);

    worker.onModuleInit();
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
    it('should create rule worker and action worker with failed handlers', () => {
      jest.clearAllMocks();
      mockWorkerInstances.length = 0;

      worker.onModuleInit();

      expect(mockWorkerInstances).toHaveLength(2);
      expect(mockWorkerInstances[0].name).toBe(QueueNameEnum.RULE);
      expect(mockWorkerInstances[1].name).toBe(QueueNameEnum.RULE_ACTION);
      expect(mockWorkerInstances[0].on).toHaveBeenCalledWith('failed', expect.any(Function));
      expect(mockWorkerInstances[1].on).toHaveBeenCalledWith('failed', expect.any(Function));
    });

    it('failed handler should log error', () => {
      const loggerSpy = jest
        .spyOn((worker as unknown as { logger: { error: (m: string, e?: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      worker.onModuleInit();

      const ruleWorker = getWorkerByName(QueueNameEnum.RULE);
      const failedCall = ruleWorker.on.mock.calls[0];
      if (!failedCall) throw new Error('failed handler was not registered');
      const [eventName, handler] = failedCall;
      expect(eventName).toBe('failed');

      handler({ id: 'job-x' }, new Error('boom'));

      expect(loggerSpy).toHaveBeenCalled();
      const [msg, errMsg] = loggerSpy.mock.calls[0] as [string, string];
      expect(msg).toContain('job-x');
      expect(errMsg).toContain('boom');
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
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith(telemetryService, attributeService, 'rule-1', 0, 3);
    });

    it('should skip disable when disableRuleAtRun=false', async () => {
      const job = {
        data: { ruleId: 'rule-1', totalActionNumber: 3, disableRuleAtRun: false },
      } as Job<QueuedRule>;

      await worker.handeRuleExecution(job);

      expect(ruleService.disableRule).not.toHaveBeenCalled();
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith(telemetryService, attributeService, 'rule-1', 0, 3);
    });
  });

  // =========================================================
  // handeRuleActionExecution — SET_DATA (TELEMETRY)
  // =========================================================
  describe('handeRuleActionExecution — SET_DATA telemetry', () => {
    it('should POST to internal telemetry endpoint and chain next action', async () => {
      const action = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: {
          scope: TelemetryScopeEnum.TELEMETRY,
          deviceId: 'dev-1',
          metricName: 'temp',
          value: 5,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 3 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://backend:3456/internal/telemetry/devices/dev-1',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: { temp: 5 } }),
        }),
      );
      expect(redisService.redisClient.hdel).toHaveBeenCalledWith(RedisKey.ruleJobId('rule-1'), 'job-1');
      expect(ruleQueueService.addRuleAction).toHaveBeenCalledWith(telemetryService, attributeService, 'rule-1', 1, 3);
    });

    it('should log error when telemetry POST fails', async () => {
      const action = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: {
          scope: TelemetryScopeEnum.TELEMETRY,
          deviceId: 'dev-1',
          metricName: 'temp',
          value: 5,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: jest.fn<Promise<string>, []>().mockResolvedValue('server error'),
      });
      const loggerSpy = jest
        .spyOn((worker as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 1 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(loggerSpy).toHaveBeenCalled();
      const [msg] = loggerSpy.mock.calls[0];
      expect(msg).toContain('Failed to save telemetry');
    });

    it('should POST to attribute endpoint when scope is not TELEMETRY', async () => {
      const action = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: {
          scope: TelemetryScopeEnum.SHARED,
          deviceId: 'dev-1',
          metricName: 'temp',
          value: 5,
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 3 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(telemetryToAttributeScope).toHaveBeenCalledWith(TelemetryScopeEnum.SHARED);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://backend:3456/internal/attributes/ATTR_SHARED/devices/dev-1',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ data: { temp: 5 } }),
        }),
      );
    });

    it('should not chain when executingActionOrder >= totalActionNumber - 1', async () => {
      const action = {
        actionType: RuleActionTypeEnum.SET_DATA,
        actionConfig: {
          scope: TelemetryScopeEnum.TELEMETRY,
          deviceId: 'dev-1',
          metricName: 'temp',
          value: 5,
        },
      } as unknown as RuleActionType;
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
      const action = {
        actionType: RuleActionTypeEnum.NOTIFICATION,
        actionConfig: {
          channel: ChannelNofityEnum.EMAIL,
          content: 'hello',
          target: 'a@b.com',
        },
      } as unknown as RuleActionType;
      ruleService.getActionByRuleIdAndOrder.mockResolvedValue(action);
      ruleService.getRuleById.mockResolvedValue({ id: 'rule-1', name: 'Rule X' });

      const job = {
        id: 'job-1',
        data: { ruleId: 'rule-1', executingActionOrder: 0, totalActionNumber: 1 },
      } as Job<QueuedActionRule>;

      await worker.handeRuleActionExecution(job);

      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      const { emitter, emailData } = getSendEmailCall();
      expect(emitter).toBe(eventEmitter);
      expect(emailData.to).toBe('a@b.com');
      expect(emailData.templateType).toBe(EmailTemplateTypeEnum.THRESHOLD_WARNING);
      expect(emailData.subject).toContain('Rule X');
    });

    it('should log error and return early when parent rule missing', async () => {
      const action = {
        actionType: RuleActionTypeEnum.NOTIFICATION,
        actionConfig: {
          channel: ChannelNofityEnum.EMAIL,
          content: 'hello',
          target: 'a@b.com',
        },
      } as unknown as RuleActionType;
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

      expect(loggerSpy).toHaveBeenCalledWith('cannot find parent rule');
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(redisService.redisClient.hdel).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // cleanRules
  // =========================================================
  describe('cleanRules', () => {
    it('should remove orphan ruleIds not in DB', async () => {
      const scan = createScanStreamMock();
      redisService.redisClient.scanStream.mockReturnValue(scan.stream);
      ruleService.getRuleRecord.mockResolvedValue({ r1: true });

      const promise = worker.cleanRules();
      scan.emitData(['rule:meta:r1', 'rule:meta:r2']);
      scan.emitEnd();
      await promise;

      expect(redisService.redisClient.scanStream).toHaveBeenCalledWith({
        match: 'rule:meta:*',
        count: 100,
      });
      expect(ruleQueueService.removeRule).toHaveBeenCalledWith('r2');
      expect(ruleQueueService.removeRule).not.toHaveBeenCalledWith('r1');
    });

    it('should do nothing when all rules exist', async () => {
      const scan = createScanStreamMock();
      redisService.redisClient.scanStream.mockReturnValue(scan.stream);
      ruleService.getRuleRecord.mockResolvedValue({ r1: true });

      const promise = worker.cleanRules();
      scan.emitData(['rule:meta:r1']);
      scan.emitEnd();
      await promise;

      expect(ruleQueueService.removeRule).not.toHaveBeenCalled();
    });

    it('should reject when scan stream errors', async () => {
      const scan = createScanStreamMock();
      redisService.redisClient.scanStream.mockReturnValue(scan.stream);

      const promise = worker.cleanRules();
      scan.emitError(new Error('scan failed'));

      await expect(promise).rejects.toThrow('scan failed');
    });
  });
});
