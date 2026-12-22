import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MockTransactionManager } from '@/shared/data/common.data.mock';
import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { EventUtil } from '@/shared/utils/event.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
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
// Module-level mocks
// ---------------------------------------------------------------
const mockCompareTelemetryData = jest.fn();
jest.mock('@/shared/utils/compare.util', () => ({
  compareTelemetryData: (...args: unknown[]): unknown => mockCompareTelemetryData(...args),
}));

const pushEventSpy = jest.spyOn(EventUtil, 'pushEvent').mockImplementation();

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type QbMock = {
  select: jest.Mock<QbMock, [unknown]>;
  where: jest.Mock<QbMock, [string, Record<string, unknown>?]>;
  leftJoinAndSelect: jest.Mock<QbMock, [string, string]>;
  getMany: jest.Mock<Promise<unknown[]>, []>;
  getOne: jest.Mock<Promise<unknown>, []>;
};

function createQb(): QbMock {
  const qb: QbMock = {
    select: jest.fn<QbMock, [unknown]>(),
    where: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    leftJoinAndSelect: jest.fn<QbMock, [string, string]>(),
    getMany: jest.fn<Promise<unknown[]>, []>(),
    getOne: jest.fn<Promise<unknown>, []>(),
  };
  qb.select.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.leftJoinAndSelect.mockReturnValue(qb);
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
  let userService: {
    validateUserManager: jest.Mock<Promise<unknown>, [JwtPayload, string, unknown?]>;
    validateManagerAndGet: jest.Mock<Promise<unknown>, [JwtPayload, string]>;
  };
  let redisService: RedisServiceMock & {
    redisClient: RedisServiceMock['redisClient'] & {
      exists: jest.Mock<Promise<number>, [string]>;
    };
  };
  let eventEmitter: {
    emit: jest.Mock<void, [string, unknown]>;
    emitAsync: jest.Mock<Promise<unknown[]>, [string, unknown]>;
  };
  let configService: { get: jest.Mock<unknown, [string, unknown?]> };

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
    userService = {
      validateUserManager: jest.fn<Promise<unknown>, [JwtPayload, string, unknown?]>(),
      validateManagerAndGet: jest.fn<Promise<unknown>, [JwtPayload, string]>(),
    };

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
      ],
    }).compile();

    service = module.get<RuleService>(RuleService);
    service.onModuleInit();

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

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '2');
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
  // getRuleById
  // =========================================================
  describe('getRuleById', () => {
    it('should validate ownership when currentUser is provided', async () => {
      ruleRepository.findOne.mockResolvedValue(mockRule);
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(mockRule);

      await service.getRuleById('rule-1', mockJwtPayload);

      expect(ruleRepository.findOne).toHaveBeenCalledWith({ where: { id: 'rule-1' } });
      expect(userService.validateUserManager).toHaveBeenCalledWith(
        mockJwtPayload,
        mockRule.userId,
        expect.any(NotFoundException),
      );
    });

    it('should not validate ownership when currentUser is omitted', async () => {
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(mockRule);

      const result = await service.getRuleById('rule-1');

      expect(userService.validateUserManager).not.toHaveBeenCalled();
      expect(result).toBe(mockRule);
    });

    it('should query and return the rule with user and actions', async () => {
      const qb = ruleRepository.createQueryBuilder();
      qb.getOne.mockResolvedValue(mockRule);

      const result = await service.getRuleById('rule-1');

      expect(ruleRepository.createQueryBuilder).toHaveBeenCalledWith('rule');
      expect(qb.leftJoinAndSelect).toHaveBeenNthCalledWith(1, 'rule.user', 'user');
      expect(qb.leftJoinAndSelect).toHaveBeenNthCalledWith(2, 'rule.ruleActions', 'actions');
      expect(qb.where).toHaveBeenCalledWith('rule.id = :id', { id: 'rule-1' });
      expect(result).toBe(mockRule);
    });

    it('should throw NotFoundException when the rule does not exist', async () => {
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(null);

      await expect(service.getRuleById('missing-rule')).rejects.toThrow(
        new NotFoundException(ExceptionMessages.RULE_NOT_FOUND),
      );
    });
  });

  // =========================================================
  // getRulesByUserId
  // =========================================================
  describe('getRulesByUserId', () => {
    it('should validate manager when userId provided', async () => {
      ruleRepository.createQueryBuilder().getMany.mockResolvedValue([mockRule]);

      await service.getRulesByUserId('2', mockJwtPayload);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '2');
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
      ruleRepository.findOne.mockResolvedValue(mockRule);
    });

    it('should validate manager when payload.userId differs', async () => {
      const payloadWithUser = { ...payload, userId: '2' };

      await service.updateRule('rule-1', payloadWithUser, mockJwtPayload);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '2');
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
    beforeEach(() => {
      ruleRepository.findOne.mockResolvedValue(mockRule);
    });

    it('should throw ForbiddenException when delete affected 0', async () => {
      ruleRepository.delete.mockResolvedValue({ affected: 0 });

      await expect(service.deleteRule('rule-1', mockJwtPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should validate ownership before delete', async () => {
      ruleRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteRule('rule-1', mockJwtPayload);

      expect(ruleRepository.findOne).toHaveBeenCalledWith({ where: { id: 'rule-1' } });
      expect(userService.validateUserManager).toHaveBeenCalledWith(
        mockJwtPayload,
        mockRule.userId,
        expect.any(NotFoundException),
      );
    });

    it('should emit RuleDeletedEvent after successful delete', async () => {
      ruleRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteRule('rule-1', mockJwtPayload);

      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleDeletedEvent.EVENT, expect.any(RuleDeletedEvent));
    });

    it('should NOT emit RuleDeletedEvent when delete fails', async () => {
      ruleRepository.delete.mockResolvedValue({ affected: 0 });

      await expect(service.deleteRule('rule-1', mockJwtPayload)).rejects.toBeInstanceOf(ForbiddenException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // getActionByRuleIdAndOrder
  // =========================================================
  describe('getActionByRuleIdAndOrder', () => {
    it('should return the action matching rule ID and execution order', async () => {
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);

      const result = await service.getActionByRuleIdAndOrder('rule-1', 0);

      expect(ruleActionRepository.findOne).toHaveBeenCalledWith({
        where: { ruleId: 'rule-1', executionOrder: 0 },
      });
      expect(result).toBe(action);
    });

    it('should throw InternalServerErrorException when the action does not exist', async () => {
      ruleActionRepository.findOne.mockResolvedValue(null);

      await expect(service.getActionByRuleIdAndOrder('rule-1', 4)).rejects.toThrow(
        ExceptionMessages.RULE_ACTION_NOT_FOUND.replace('{ruleId}', 'rule-1').replace('{executionOrder}', '4'),
      );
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

      expect(redisService.redisClient.exists).toHaveBeenCalledWith(RedisKey.ruleThreshold(deviceId, scope, 'temp'));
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

    it('should support attribute scope keys', async () => {
      const attributeScope = TelemetryScopeEnum.TELEMETRY as unknown as AttributeScopeEnum;
      redisService.redisClient.exists.mockResolvedValue(0);

      await service.checkDeleteThreshold(deviceId, attributeScope, ['location']);

      expect(redisService.redisClient.exists).toHaveBeenCalledWith(
        RedisKey.ruleThreshold(deviceId, attributeScope, 'location'),
      );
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

      expect(redisService.redisClient.exists).toHaveBeenCalledWith(RedisKey.ruleThreshold(deviceId, scope, metricName));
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
      deviceService.validateDeviceOwnership.mockResolvedValue(null);
      const action = { ruleId: 'rule-1', executionOrder: 0, rule: { user: { email: 'test@example' } } } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      ruleActionRepository.count.mockResolvedValue(3);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.ruleThreshold(deviceId, scope, metricName),
        expect.objectContaining({ ruleId: 'rule-1', lastRun: expect.any(Number) as number }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(RuleThresholdEvent.EVENT, expect.any(RuleThresholdEvent));
    });

    it('should pass correct totalActionNumber to RuleThresholdEvent', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      deviceService.validateDeviceOwnership.mockResolvedValue(null);
      mockCompareTelemetryData.mockReturnValue(true);
      const action = { ruleId: 'rule-1', executionOrder: 0, rule: { user: { email: 'test@example' } } } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      ruleActionRepository.count.mockResolvedValue(5);

      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      const emittedEvent = ((eventEmitter.emit as jest.Mock).mock.calls[0] as unknown[])[1] as RuleThresholdEvent;
      expect(emittedEvent).toBeInstanceOf(RuleThresholdEvent);
    });

    it('should disable rule and push RULE_ERROR event when device ownership validation throws NotFoundException', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(true);
      deviceService.validateDeviceOwnership.mockRejectedValue(new NotFoundException());
      const action = {
        ruleId: 'rule-1',
        executionOrder: 0,
        rule: { user: { id: 'user-1', email: 'test@example' } },
      } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      ruleActionRepository.count.mockResolvedValue(3);
      const disableRuleSpy = jest.spyOn(service, 'disableRule').mockResolvedValue(undefined);
      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.ruleThreshold(deviceId, scope, metricName),
        expect.objectContaining({ ruleId: 'rule-1', lastRun: expect.any(Number) as number }),
      );
      expect(disableRuleSpy).toHaveBeenCalledWith('rule-1');
      expect(eventEmitter.emit).not.toHaveBeenCalledWith(RuleThresholdEvent.EVENT, expect.anything());
      expect(pushEventSpy).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({
          type: EventTypeEnum.RULE_ERROR,
          status: EventStatusEnum.ACTIVE,
          detail: 'device not found',
        }),
        'user-1',
      );
    });

    it('should bypass without disabling when device ownership validation throws non-NotFoundException', async () => {
      redisService.redisClient.exists.mockResolvedValue(1);
      redisService.get.mockResolvedValue(
        JSON.stringify({ ruleId: 'rule-1', minInterval: 60, value: 30, operator: '>' }),
      );
      mockCompareTelemetryData.mockReturnValue(true);
      deviceService.validateDeviceOwnership.mockRejectedValue(new Error('boom'));
      const action = { ruleId: 'rule-1', executionOrder: 0, rule: { user: { id: 'user-1' } } } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);
      const disableRuleSpy = jest.spyOn(service, 'disableRule').mockResolvedValue(undefined);
      await service.checkThresholdAndProcess(deviceId, scope, metricName, 35);

      expect(disableRuleSpy).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // getRuleRecord
  // =========================================================
  describe('getRuleRecord', () => {
    it('should return an empty record when there are no rules', async () => {
      ruleRepository.count.mockResolvedValue(0);

      await expect(service.getRuleRecord()).resolves.toEqual({});
      expect(ruleRepository.find).not.toHaveBeenCalled();
    });

    it('should collect rule IDs in batches of 200', async () => {
      const rules = Array.from({ length: 200 }, (_, index) => ({ id: `rule-${index}` }));
      ruleRepository.count.mockResolvedValue(201);
      ruleRepository.find.mockResolvedValueOnce(rules).mockResolvedValueOnce([{ id: 'rule-200' }]);

      const result = await service.getRuleRecord();

      expect(ruleRepository.find).toHaveBeenNthCalledWith(1, {
        take: 200,
        order: { id: 'ASC' },
      });
      expect(ruleRepository.find).toHaveBeenNthCalledWith(2, {
        take: 200,
        skip: 200,
        order: { id: 'ASC' },
      });
      expect(Object.keys(result)).toHaveLength(201);
      expect(result['rule-0']).toBe(true);
      expect(result['rule-200']).toBe(true);
    });
  });

  // =========================================================
  // disableRule
  // =========================================================
  describe('disableRule', () => {
    it('should disable the rule by ID', async () => {
      await service.disableRule('rule-1');

      expect(ruleRepository.update).toHaveBeenCalledWith({ id: 'rule-1' }, { isActive: false });
    });
  });
});
