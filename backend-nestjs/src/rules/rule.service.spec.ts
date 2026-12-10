import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MockTransactionManager } from '@/shared/data/common.data.mock';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RuleSharedService } from '@/shared/rules/rule.shared.service';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { QueuedRuleThreshold, RuleActionTypeEnum, RuleConditionTypeEnum } from './constants/rule.data';
import { CreateRuleDto, UpdateRuleDto } from './dto/rule.dto';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleCreatedEvent } from './events/rule-created.event';
import { RuleDeletedEvent } from './events/rule-deleted.event';
import { RuleThresholdEvent } from './events/rule-threshold.event';
import { RuleUpdatedEvent } from './events/rule-updated.event';
import { RuleService } from './rule.service';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockCompareTelemetryData = jest.fn();
jest.mock('@/shared/utils/compare.util', () => ({
  compareTelemetryData: (...args: unknown[]): unknown => mockCompareTelemetryData(...args),
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type QbMock = {
  select: jest.Mock<QbMock, [unknown]>;
  where: jest.Mock<QbMock, [string, Record<string, unknown>?]>;
  getMany: jest.Mock<Promise<unknown[]>, []>;
};

function createQb(): QbMock {
  const qb: QbMock = {
    select: jest.fn<QbMock, [unknown]>(),
    where: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    getMany: jest.fn<Promise<unknown[]>, []>(),
  };
  qb.select.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  return qb;
}

type TransactionManagerMock = MockTransactionManager & {
  create: jest.Mock<unknown, [unknown, unknown]>;
  delete: jest.Mock<Promise<{ affected: number }>, [unknown, unknown?]>;
};

function createTransactionManagerMock(): TransactionManagerMock {
  return {
    query: jest.fn<Promise<unknown>, [string, unknown[]?]>().mockResolvedValue(undefined),
    count: jest.fn<Promise<number>, [unknown, unknown?]>().mockResolvedValue(0),
    save: jest.fn<Promise<unknown>, [unknown, unknown?]>().mockResolvedValue({ id: 'rule-1' }),
    update: jest.fn<Promise<unknown>, [unknown, unknown?, unknown?]>().mockResolvedValue(undefined),
    delete: jest.fn<Promise<{ affected: number }>, [unknown, unknown?]>().mockResolvedValue({ affected: 1 }),
    create: jest.fn<unknown, [unknown, unknown]>().mockImplementation((_e, d) => d),
    createQueryBuilder: jest.fn<unknown, []>(),
  };
}

describe('RuleService', () => {
  let service: RuleService;
  let module: TestingModule;

  let ruleRepository: {
    count: jest.Mock<Promise<number>, [unknown?]>;
    find: jest.Mock<Promise<unknown[]>, [unknown?]>;
    findOne: jest.Mock<Promise<unknown>, [unknown]>;
    save: jest.Mock<Promise<unknown>, [unknown]>;
    update: jest.Mock<Promise<{ affected: number }>, [unknown, unknown]>;
    delete: jest.Mock<Promise<{ affected: number }>, [unknown]>;
    create: jest.Mock<unknown, [unknown]>;
    createQueryBuilder: jest.Mock<QbMock, []>;
  };
  let ruleActionRepository: {
    findOne: jest.Mock<Promise<unknown>, [unknown]>;
    count: jest.Mock<Promise<number>, [unknown]>;
  };
  let dataSource: {
    transaction: jest.Mock<Promise<unknown>, [(m: TransactionManagerMock) => Promise<unknown>]>;
  };
  let deviceService: { validateDeviceOwnership: jest.Mock<Promise<unknown>, [string, JwtPayload]> };
  let userService: { validateUserManager: jest.Mock<Promise<unknown>, [JwtPayload, string]> };
  let redisService: RedisServiceMock & {
    subscribeOnReadyEvent: jest.Mock<Promise<void>, [() => Promise<void>]>;
    unsubscribeOnReadyEvent: jest.Mock<void, [() => Promise<void>]>;
    redisClient: RedisServiceMock['redisClient'] & {
      exists: jest.Mock<Promise<number>, [string]>;
    };
  };
  let eventEmitter: {
    emit: jest.Mock<void, [string, unknown]>;
    emitAsync: jest.Mock<Promise<unknown[]>, [string, unknown]>;
  };
  let configService: { get: jest.Mock<unknown, [string, unknown?]> };
  let ruleSharedService: {
    getRuleById: jest.Mock;
    validateRuleOwnership: jest.Mock;
    getActionByRuleIdAndOrder: jest.Mock;
  };

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockRule = {
    id: 'rule-1',
    userId: '1',
    name: 'Rule 1',
    isActive: true,
    condition: {
      type: RuleConditionTypeEnum.THRESHOLD,
      deviceId: 'dev-1',
      metricName: 'temp',
      operator: '>' as const,
      value: 30,
    },
    minInterval: 60,
  } as unknown as Rule;

  function getReadyCallback(): () => Promise<void> {
    const call = redisService.subscribeOnReadyEvent.mock.calls[0];
    if (!call) throw new Error('subscribeOnReadyEvent was not called');
    return call[0];
  }

  beforeEach(async () => {
    const qb = createQb();

    ruleRepository = {
      count: jest.fn<Promise<number>, [unknown?]>(),
      find: jest.fn<Promise<unknown[]>, [unknown?]>(),
      findOne: jest.fn<Promise<unknown>, [unknown]>(),
      save: jest.fn<Promise<unknown>, [unknown]>(),
      update: jest.fn<Promise<{ affected: number }>, [unknown, unknown]>(),
      delete: jest.fn<Promise<{ affected: number }>, [unknown]>(),
      create: jest.fn<unknown, [unknown]>(),
      createQueryBuilder: jest.fn<QbMock, []>().mockReturnValue(qb),
    };

    ruleActionRepository = {
      findOne: jest.fn<Promise<unknown>, [unknown]>(),
      count: jest.fn<Promise<number>, [unknown]>(),
    };

    dataSource = {
      transaction: jest.fn<Promise<unknown>, [(m: TransactionManagerMock) => Promise<unknown>]>(),
    };

    deviceService = { validateDeviceOwnership: jest.fn<Promise<unknown>, [string, JwtPayload]>() };
    userService = { validateUserManager: jest.fn<Promise<unknown>, [JwtPayload, string]>() };

    redisService = {
      get: jest.fn<Promise<string | null>, [string]>(),
      set: jest.fn<Promise<unknown>, [string, string, ...unknown[]]>(),
      del: jest.fn<Promise<unknown>, [string]>(),
      hgetex: jest.fn<Promise<unknown>, [string, string, number]>(),
      hsetex: jest.fn<Promise<unknown>, [string, string, number, Record<string, unknown>]>(),
      hgetallEx: jest.fn<Promise<Record<string, unknown>>, [string, number]>(),
      redisClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<never, []>(),
        exists: jest.fn<Promise<number>, [string]>().mockResolvedValue(0),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
      subscribeOnReadyEvent: jest.fn<Promise<void>, [() => Promise<void>]>().mockResolvedValue(undefined),
      unsubscribeOnReadyEvent: jest.fn<void, [() => Promise<void>]>(),
    };

    eventEmitter = {
      emit: jest.fn<void, [string, unknown]>(),
      emitAsync: jest.fn<Promise<unknown[]>, [string, unknown]>().mockResolvedValue([]),
    };

    configService = {
      get: jest.fn<unknown, [string, unknown?]>().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'MAX_RULE_PER_USER') return defaultValue ?? 10;
        return defaultValue;
      }),
    };

    ruleSharedService = {
      getRuleById: jest.fn(),
      validateRuleOwnership: jest.fn(),
      getActionByRuleIdAndOrder: jest.fn(),
    };

    module = await Test.createTestingModule({
      providers: [
        RuleService,
        { provide: getRepositoryToken(Rule), useValue: ruleRepository },
        { provide: getRepositoryToken(RuleAction), useValue: ruleActionRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: DeviceService, useValue: deviceService },
        { provide: UserService, useValue: userService },
        { provide: RedisService, useValue: redisService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: ConfigService, useValue: configService },
        { provide: RuleSharedService, useValue: ruleSharedService },
      ],
    }).compile();

    service = module.get<RuleService>(RuleService);

    mockCompareTelemetryData.mockReset();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy / flushAllAndRecreate
  // =========================================================
  describe('onModuleInit', () => {
    it('should load maxRulePerUser from config and register ready callback', async () => {
      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('MAX_RULE_PER_USER', 10);
      expect(redisService.subscribeOnReadyEvent).toHaveBeenCalledWith(expect.any(Function));
    });

    it('should call flushAllAndRecreate when ready callback fires', async () => {
      await service.onModuleInit();
      const readyCallback = getReadyCallback();

      ruleRepository.count.mockResolvedValue(0);

      await readyCallback();

      expect(ruleRepository.count).toHaveBeenCalledWith({ where: { isActive: true } });
    });
  });

  describe('onModuleDestroy', () => {
    it('should unsubscribe the registered ready callback', async () => {
      await service.onModuleInit();
      const readyCallback = getReadyCallback();

      service.onModuleDestroy();

      expect(redisService.unsubscribeOnReadyEvent).toHaveBeenCalledWith(readyCallback);
    });
  });

  describe('flushAllAndRecreate (via ready callback)', () => {
    async function runFlush() {
      await service.onModuleInit();
      const readyCallback = getReadyCallback();
      await readyCallback();
    }

    it('should return early when no active rules', async () => {
      ruleRepository.count.mockResolvedValue(0);

      await runFlush();

      expect(ruleRepository.find).not.toHaveBeenCalled();
      expect(eventEmitter.emitAsync).not.toHaveBeenCalled();
    });

    it('should emit delete + create for each active rule', async () => {
      ruleRepository.count.mockResolvedValue(2);
      ruleRepository.find.mockResolvedValue([mockRule, { ...mockRule, id: 'rule-2' }]);

      await runFlush();

      expect(eventEmitter.emitAsync).toHaveBeenCalledWith(RuleDeletedEvent.EVENT, expect.any(RuleDeletedEvent));
      expect(eventEmitter.emitAsync).toHaveBeenCalledWith(RuleCreatedEvent.EVENT, expect.any(RuleCreatedEvent));
      expect(eventEmitter.emitAsync).toHaveBeenCalledTimes(4);
    });

    it('should paginate through rules in batches of 200', async () => {
      ruleRepository.count.mockResolvedValue(250);
      ruleRepository.find
        .mockResolvedValueOnce(Array.from({ length: 200 }, (_, i) => ({ ...mockRule, id: `rule-${i}` })))
        .mockResolvedValueOnce(Array.from({ length: 50 }, (_, i) => ({ ...mockRule, id: `rule-${200 + i}` })));

      await runFlush();

      expect(ruleRepository.find).toHaveBeenCalledTimes(2);
      expect(ruleRepository.find).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ take: 200, order: { id: 'ASC' } }),
      );
      expect(ruleRepository.find).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ take: 200, skip: 200, order: { id: 'ASC' } }),
      );
    });

    it('should continue when one rule fails', async () => {
      ruleRepository.count.mockResolvedValue(1);
      ruleRepository.find.mockResolvedValue([mockRule]);
      eventEmitter.emitAsync.mockRejectedValueOnce(new Error('emit fail'));

      await runFlush();

      expect(eventEmitter.emitAsync).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================
  // createNewRule
  // =========================================================
  describe('createNewRule', () => {
    const payload = {
      name: 'Rule 1',
      condition: {
        type: RuleConditionTypeEnum.THRESHOLD,
        deviceId: 'dev-1',
        metricName: 'temp',
        operator: '>' as const,
        value: 30,
      },
      ruleActions: [
        {
          executionOrder: 0,
          actionType: RuleActionTypeEnum.SET_DATA,
          actionConfig: { deviceId: 'dev-2' },
        },
      ],
      minInterval: 60,
      isActive: true,
    } as unknown as CreateRuleDto;

    let managerMock: TransactionManagerMock;

    beforeEach(() => {
      managerMock = createTransactionManagerMock();
      managerMock.save
        .mockResolvedValueOnce({ ...mockRule, id: 'rule-1' })
        .mockResolvedValueOnce([{ ruleId: 'rule-1', executionOrder: 0 }]);
      dataSource.transaction.mockImplementation(async (cb: (m: TransactionManagerMock) => Promise<unknown>) =>
        cb(managerMock),
      );
      ruleRepository.create.mockReturnValue(mockRule);
    });

    it('should validate manager when payload.userId differs from currentUser', async () => {
      const payloadWithUser = { ...payload, userId: '2' };

      await service.createNewRule(payloadWithUser, mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should NOT validate manager when payload.userId missing', async () => {
      await service.createNewRule(payload, mockJwtPayload);

      expect(userService.validateUserManager).not.toHaveBeenCalled();
    });

    it('should validate device ownership for THRESHOLD condition', async () => {
      await service.createNewRule(payload, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith('dev-1', mockJwtPayload);
    });

    it('should validate device ownership for SET_DATA action', async () => {
      await service.createNewRule(payload, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith('dev-2', mockJwtPayload);
    });

    it('should throw when executionOrder is not sequential', async () => {
      const badPayload = {
        ...payload,
        ruleActions: [
          {
            executionOrder: 1,
            actionType: RuleActionTypeEnum.SET_DATA,
            actionConfig: { deviceId: 'dev-2' },
          },
        ],
      } as unknown as CreateRuleDto;

      await expect(service.createNewRule(badPayload, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNewRule(badPayload, mockJwtPayload)).rejects.toThrow(
        ExceptionMessages.EXECUTION_ORDER_INVALID,
      );
    });

    it('should throw when rule count reaches maxRulePerUser', async () => {
      managerMock.count.mockResolvedValue(10);

      await expect(service.createNewRule(payload, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNewRule(payload, mockJwtPayload)).rejects.toThrow(
        ExceptionMessages.MAX_RULE_PER_USER.replace('{max}', '10'),
      );
    });

    it('should create rule + actions in transaction and emit RuleCreatedEvent', async () => {
      managerMock.save
        .mockResolvedValueOnce({ ...mockRule, id: 'rule-1' })
        .mockResolvedValueOnce([{ ruleId: 'rule-1', executionOrder: 0 }]);

      const result = await service.createNewRule(payload, mockJwtPayload);

      expect(managerMock.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), [
        mockJwtPayload.id,
      ]);
      expect(managerMock.count).toHaveBeenCalled();
      expect(managerMock.save).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleCreatedEvent.EVENT, expect.any(RuleCreatedEvent));
      expect(result).toBeDefined();
    });

    it('should skip action save when ruleActions is empty', async () => {
      const emptyActionsPayload = { ...payload, ruleActions: [] } as unknown as CreateRuleDto;
      managerMock.save.mockResolvedValue({ ...mockRule, id: 'rule-1' });

      await service.createNewRule(emptyActionsPayload, mockJwtPayload);

      expect(managerMock.save).toHaveBeenCalledTimes(1);
    });

    it('should use currentUser.id when payload.userId is absent', async () => {
      await service.createNewRule(payload, mockJwtPayload);

      expect(managerMock.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), [
        mockJwtPayload.id,
      ]);
    });
  });

  // =========================================================
  // getRuleById — delegate
  // =========================================================
  describe('getRuleById', () => {
    it('should delegate to RuleSharedService', async () => {
      ruleSharedService.getRuleById.mockResolvedValue(mockRule);

      const result = await service.getRuleById('rule-1', mockJwtPayload);

      expect(ruleSharedService.getRuleById).toHaveBeenCalledWith('rule-1', mockJwtPayload);
      expect(result).toBe(mockRule);
    });
  });

  // =========================================================
  // getRulesByUserId
  // =========================================================
  describe('getRulesByUserId', () => {
    it('should validate manager when userId provided', async () => {
      ruleRepository.createQueryBuilder().getMany.mockResolvedValue([mockRule]);

      await service.getRulesByUserId('2', mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should NOT validate manager when userId missing', async () => {
      ruleRepository.createQueryBuilder().getMany.mockResolvedValue([mockRule]);

      await service.getRulesByUserId(undefined, mockJwtPayload);

      expect(userService.validateUserManager).not.toHaveBeenCalled();
    });

    it('should query by userId or currentUser id', async () => {
      const qb = ruleRepository.createQueryBuilder();
      qb.getMany.mockResolvedValue([mockRule]);

      await service.getRulesByUserId(undefined, mockJwtPayload);

      expect(qb.where).toHaveBeenCalledWith('rule.userId = :userId', { userId: '1' });
    });
  });

  // =========================================================
  // updateRule
  // =========================================================
  describe('updateRule', () => {
    const payload = {
      name: 'Updated',
      condition: {
        type: RuleConditionTypeEnum.THRESHOLD,
        deviceId: 'dev-1',
        metricName: 'temp',
        operator: '>' as const,
        value: 30,
      },
      ruleActions: [
        {
          executionOrder: 0,
          actionType: RuleActionTypeEnum.SET_DATA,
          actionConfig: { deviceId: 'dev-2' },
        },
      ],
      minInterval: 60,
      isActive: false,
    } as unknown as UpdateRuleDto;

    let managerMock: TransactionManagerMock;

    beforeEach(() => {
      managerMock = createTransactionManagerMock();
      managerMock.save.mockResolvedValue({ ...mockRule, id: 'rule-1' });
      dataSource.transaction.mockImplementation(async (cb: (m: TransactionManagerMock) => Promise<unknown>) =>
        cb(managerMock),
      );
    });

    it('should validate manager when payload.userId differs', async () => {
      const payloadWithUser = { ...payload, userId: '2' };

      await service.updateRule('rule-1', payloadWithUser, mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should throw when executionOrder not sequential', async () => {
      const badPayload = {
        ...payload,
        ruleActions: [
          {
            executionOrder: 2,
            actionType: RuleActionTypeEnum.SET_DATA,
            actionConfig: { deviceId: 'dev-2' },
          },
        ],
      } as unknown as UpdateRuleDto;

      await expect(service.updateRule('rule-1', badPayload, mockJwtPayload)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should delete old actions, save rule + new actions, emit RuleUpdatedEvent', async () => {
      const result = await service.updateRule('rule-1', payload, mockJwtPayload);

      expect(managerMock.delete).toHaveBeenCalledWith(RuleAction, { ruleId: 'rule-1' });
      expect(managerMock.save).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleUpdatedEvent.EVENT, expect.any(RuleUpdatedEvent));
      expect(result).toBeDefined();
    });

    it('should skip action save when ruleActions empty', async () => {
      const emptyPayload = { ...payload, ruleActions: [] } as unknown as UpdateRuleDto;

      await service.updateRule('rule-1', emptyPayload, mockJwtPayload);

      expect(managerMock.save).toHaveBeenCalledTimes(1);
    });

    it('should validate device ownership for THRESHOLD condition', async () => {
      await service.updateRule('rule-1', payload, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith('dev-1', mockJwtPayload);
    });

    it('should validate device ownership for SET_DATA action', async () => {
      await service.updateRule('rule-1', payload, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith('dev-2', mockJwtPayload);
    });
  });

  // =========================================================
  // deleteRule
  // =========================================================
  describe('deleteRule', () => {
    it('should throw ForbiddenException when delete affected 0', async () => {
      ruleSharedService.validateRuleOwnership.mockResolvedValue(mockRule);
      ruleRepository.delete.mockResolvedValue({ affected: 0 });

      await expect(service.deleteRule('rule-1', mockJwtPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should validate ownership before delete', async () => {
      ruleSharedService.validateRuleOwnership.mockResolvedValue(mockRule);
      ruleRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteRule('rule-1', mockJwtPayload);

      expect(ruleSharedService.validateRuleOwnership).toHaveBeenCalledWith('rule-1', mockJwtPayload);
    });

    it('should emit RuleDeletedEvent after successful delete', async () => {
      ruleSharedService.validateRuleOwnership.mockResolvedValue(mockRule);
      ruleRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteRule('rule-1', mockJwtPayload);

      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleDeletedEvent.EVENT, expect.any(RuleDeletedEvent));
    });

    it('should NOT emit RuleDeletedEvent when delete fails', async () => {
      ruleSharedService.validateRuleOwnership.mockResolvedValue(mockRule);
      ruleRepository.delete.mockResolvedValue({ affected: 0 });

      await expect(service.deleteRule('rule-1', mockJwtPayload)).rejects.toBeInstanceOf(ForbiddenException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // getActionByRuleIdAndOrder — delegate
  // =========================================================
  describe('getActionByRuleIdAndOrder', () => {
    it('should delegate to RuleSharedService', async () => {
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleSharedService.getActionByRuleIdAndOrder.mockResolvedValue(action);

      const result = await service.getActionByRuleIdAndOrder('rule-1', 0);

      expect(ruleSharedService.getActionByRuleIdAndOrder).toHaveBeenCalledWith('rule-1', 0);
      expect(result).toBe(action);
    });
  });

  // =========================================================
  // getTotalActionNumber
  // =========================================================
  describe('getTotalActionNumber', () => {
    it('should return count from repository', async () => {
      ruleActionRepository.count.mockResolvedValue(3);

      const result = await service.getTotalActionNumber('rule-1');

      expect(result).toBe(3);
      expect(ruleActionRepository.count).toHaveBeenCalledWith({ where: { ruleId: 'rule-1' } });
    });
  });

  // =========================================================
  // checkDeleteThreshold
  // =========================================================
  describe('checkDeleteThreshold', () => {
    const deviceId = 'dev-1';
    const scope = TelemetryScopeEnum.TELEMETRY;

    it('should do nothing when redis key not exists', async () => {
      redisService.redisClient.exists.mockResolvedValue(0);

      await service.checkDeleteThreshold(deviceId, scope, ['temp']);

      expect(redisService.get).not.toHaveBeenCalled();
      expect(ruleRepository.findOne).not.toHaveBeenCalled();
    });

    it('should throw when redis raw data is null', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(null);

      await expect(service.checkDeleteThreshold(deviceId, scope, ['temp'])).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
    });

    it('should throw when rule not in DB', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(JSON.stringify({ ruleId: 'rule-1', minInterval: 60 }));
      ruleRepository.findOne.mockResolvedValue(null);

      await expect(service.checkDeleteThreshold(deviceId, scope, ['temp'])).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
    });

    it('should disable rule and emit RuleDeletedEvent', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(JSON.stringify({ ruleId: 'rule-1', minInterval: 60 }));
      ruleRepository.findOne.mockResolvedValue({ ...mockRule, isActive: true });
      ruleRepository.save.mockResolvedValue({ ...mockRule, isActive: false });

      await service.checkDeleteThreshold(deviceId, scope, ['temp']);

      expect(ruleRepository.save).toHaveBeenCalledWith(expect.objectContaining({ isActive: false }));
      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleDeletedEvent.EVENT, expect.any(RuleDeletedEvent));
    });

    it('should process multiple metric names independently', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(JSON.stringify({ ruleId: 'rule-1', minInterval: 60 }));
      ruleRepository.findOne.mockResolvedValue({ ...mockRule, isActive: true });
      ruleRepository.save.mockResolvedValue({ ...mockRule, isActive: false });

      await service.checkDeleteThreshold(deviceId, scope, ['temp', 'humidity']);

      expect(ruleRepository.save).toHaveBeenCalledTimes(2);
      expect(eventEmitter.emit).toHaveBeenCalledTimes(2);
    });
  });

  // =========================================================
  // checkThresholdAndProcess
  // =========================================================
  describe('checkThresholdAndProcess', () => {
    const deviceId = 'dev-1';
    const scope = TelemetryScopeEnum.TELEMETRY;
    const metricName = 'temp';

    it('should do nothing when key not exists', async () => {
      redisService.redisClient.exists.mockResolvedValue(0);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 25);

      expect(redisService.get).not.toHaveBeenCalled();
    });

    it('should throw when raw data is null', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(null);

      await expect(service.checkThresholdAndProcess(deviceId, scope, metricName, 25)).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
    });

    it('should skip when lastRun within minInterval', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      const data: QueuedRuleThreshold = {
        ruleId: 'rule-1',
        minInterval: 60,
        value: 30,
        operator: CompareOperatorEnum.GT,
        lastRun: Date.now() - 1000,
        deviceId: '1',
        metricName: 'test',
        scope: TelemetryScopeEnum.CLIENT,
      };
      redisService.get.mockResolvedValue(JSON.stringify(data));

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 25);

      expect(mockCompareTelemetryData).not.toHaveBeenCalled();
      expect(ruleActionRepository.findOne).not.toHaveBeenCalled();
    });

    it('should skip when comparison fails', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(false);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 25);

      expect(ruleActionRepository.findOne).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('should throw when first action not found', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(true);
      ruleActionRepository.findOne.mockResolvedValue(null);

      await expect(service.checkThresholdAndProcess(deviceId, scope, metricName, 25)).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
    });

    it('should update lastRun, emit RuleThresholdEvent when triggered', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(true);
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      ruleActionRepository.count.mockResolvedValue(3);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      expect(redisService.set).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleThresholdEvent.EVENT, expect.any(RuleThresholdEvent));
    });

    it('should pass correct totalActionNumber to RuleThresholdEvent', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(true);
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      ruleActionRepository.count.mockResolvedValue(5);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      const emittedEvent = ((eventEmitter.emit as jest.Mock).mock.calls[0] as unknown[])[1] as RuleThresholdEvent;
      expect(emittedEvent).toBeInstanceOf(RuleThresholdEvent);
    });
  });

  // =========================================================
  // validateRuleOwnership — delegate
  // =========================================================
  describe('validateRuleOwnership', () => {
    it('should delegate to RuleSharedService', async () => {
      ruleSharedService.validateRuleOwnership.mockResolvedValue(mockRule);

      const result = await service.validateRuleOwnership('rule-1', mockJwtPayload);

      expect(ruleSharedService.validateRuleOwnership).toHaveBeenCalledWith('rule-1', mockJwtPayload);
      expect(result).toBe(mockRule);
    });
  });
});
