import { JwtPayload } from '@/auth/constants/auth.data';
import { RuleConditionTypeEnum } from '@/rules/constants/rule.data';
import { RuleAction } from '@/rules/entities/rule-action.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { ForbiddenException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ExceptionMessages } from '../data/common.constant';
import { RuleSharedService } from './rule.shared.service';

type QbMock = {
  leftJoinAndSelect: jest.Mock<QbMock, [string, string]>;
  select: jest.Mock<QbMock, [unknown]>;
  where: jest.Mock<QbMock, [string, Record<string, unknown>?]>;
  getOne: jest.Mock<Promise<unknown>, []>;
};

function createQb(): QbMock {
  const qb: QbMock = {
    leftJoinAndSelect: jest.fn<QbMock, [string, string]>(),
    select: jest.fn<QbMock, [unknown]>(),
    where: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    getOne: jest.fn<Promise<unknown>, []>(),
  };
  qb.leftJoinAndSelect.mockReturnValue(qb);
  qb.select.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  return qb;
}

describe('RuleSharedService', () => {
  let service: RuleSharedService;
  let module: TestingModule;

  let ruleRepository: {
    findOne: jest.Mock<Promise<unknown>, [unknown]>;
    createQueryBuilder: jest.Mock<QbMock, []>;
  };
  let ruleActionRepository: {
    findOne: jest.Mock<Promise<unknown>, [unknown]>;
  };
  let userService: { validateUserManager: jest.Mock<Promise<unknown>, [JwtPayload, string]> };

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
      findOne: jest.fn<Promise<unknown>, [unknown]>(),
      createQueryBuilder: jest.fn<QbMock, []>().mockReturnValue(qb),
    };
    ruleActionRepository = {
      findOne: jest.fn<Promise<unknown>, [unknown]>(),
    };
    userService = { validateUserManager: jest.fn<Promise<unknown>, [JwtPayload, string]>() };

    module = await Test.createTestingModule({
      providers: [
        RuleSharedService,
        { provide: getRepositoryToken(Rule), useValue: ruleRepository },
        { provide: getRepositoryToken(RuleAction), useValue: ruleActionRepository },
        { provide: UserService, useValue: userService },
      ],
    }).compile();

    service = module.get<RuleSharedService>(RuleSharedService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // getRuleById
  // =========================================================
  describe('getRuleById', () => {
    it('should throw NotFoundException when rule not found', async () => {
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(null);

      await expect(service.getRuleById('missing')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getRuleById('missing')).rejects.toThrow(ExceptionMessages.RULE_NOT_FOUND);
    });

    it('should NOT validate ownership when currentUser missing', async () => {
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(mockRule);

      await service.getRuleById('rule-1');

      expect(userService.validateUserManager).not.toHaveBeenCalled();
    });

    it('should validate ownership when currentUser provided', async () => {
      ruleRepository.findOne.mockResolvedValue(mockRule);
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue(mockRule);

      await service.getRuleById('rule-1', mockJwtPayload);

      expect(ruleRepository.findOne).toHaveBeenCalledWith({ where: { id: 'rule-1' } });
      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '1');
    });

    it('should query with user + actions joins and select fields', async () => {
      const qb = ruleRepository.createQueryBuilder();
      qb.getOne.mockResolvedValue(mockRule);

      await service.getRuleById('rule-1');

      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('rule.user', 'user');
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('rule.ruleActions', 'actions');
      expect(qb.select).toHaveBeenCalledWith(
        expect.arrayContaining([
          'rule.id',
          'rule.userId',
          'rule.name',
          'rule.isActive',
          'rule.condition',
          'rule.minInterval',
        ]),
      );
      expect(qb.where).toHaveBeenCalledWith('rule.id = :id', { id: 'rule-1' });
    });

    it('should return rule with user + actions', async () => {
      ruleRepository.createQueryBuilder().getOne.mockResolvedValue({
        ...mockRule,
        user: { id: '1' },
        ruleActions: [],
      });

      const result = await service.getRuleById('rule-1');

      expect(result).toBeDefined();
    });
  });

  // =========================================================
  // validateRuleOwnership
  // =========================================================
  describe('validateRuleOwnership', () => {
    it('should throw ForbiddenException when rule not found', async () => {
      ruleRepository.findOne.mockResolvedValue(null);

      await expect(service.validateRuleOwnership('rule-1', mockJwtPayload)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.validateRuleOwnership('rule-1', mockJwtPayload)).rejects.toThrow(
        ExceptionMessages.NO_AUTHORITY_FOR_USER,
      );
    });

    it('should validate manager against rule.userId', async () => {
      ruleRepository.findOne.mockResolvedValue(mockRule);

      const result = await service.validateRuleOwnership('rule-1', mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '1');
      expect(result).toBe(mockRule);
    });
  });

  // =========================================================
  // getActionByRuleIdAndOrder
  // =========================================================
  describe('getActionByRuleIdAndOrder', () => {
    it('should throw InternalServerErrorException when not found', async () => {
      ruleActionRepository.findOne.mockResolvedValue(null);

      await expect(service.getActionByRuleIdAndOrder('rule-1', 0)).rejects.toBeInstanceOf(InternalServerErrorException);
      await expect(service.getActionByRuleIdAndOrder('rule-1', 0)).rejects.toThrow(
        ExceptionMessages.RULE_ACTION_NOT_FOUND.replace('{ruleId}', 'rule-1').replace('{executionOrder}', '0'),
      );
    });

    it('should query by ruleId + executionOrder', async () => {
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);

      await service.getActionByRuleIdAndOrder('rule-1', 0);

      expect(ruleActionRepository.findOne).toHaveBeenCalledWith({
        where: { ruleId: 'rule-1', executionOrder: 0 },
      });
    });

    it('should return action when found', async () => {
      const action = { ruleId: 'rule-1', executionOrder: 0 } as RuleAction;
      ruleActionRepository.findOne.mockResolvedValue(action);

      const result = await service.getActionByRuleIdAndOrder('rule-1', 0);

      expect(result).toBe(action);
    });
  });
});
