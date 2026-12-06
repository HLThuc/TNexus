import { CompareOperatorEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ChannelNofityEnum,
  RuleActionTypeEnum,
  RuleConditionTypeEnum,
  SubConditionTypeEnum,
} from '../constants/rule.data';
import { CreateRuleDto, GetRulesByUserIdQuery, RuleMetaDto, ThresholdConditionDto } from './rule.dto';

describe('Rule DTOs', () => {
  // =========================================================
  // Helpers
  // =========================================================
  function makeThresholdCondition(): Record<string, unknown> {
    return {
      type: RuleConditionTypeEnum.THRESHOLD,
      deviceId: '123',
      metricName: 'temp',
      scope: TelemetryScopeEnum.TELEMETRY,
      operator: CompareOperatorEnum.GT,
      value: 30,
    };
  }

  function makeOnceCondition(): Record<string, unknown> {
    return {
      type: RuleConditionTypeEnum.ONCE,
      startTime: new Date(Date.now() + 86_400_000).toISOString(),
    };
  }

  function makeSetDataAction(): Record<string, unknown> {
    return {
      actionType: RuleActionTypeEnum.SET_DATA,
      executionOrder: 0,
      actionConfig: {
        deviceId: '123',
        scope: TelemetryScopeEnum.TELEMETRY,
        metricName: 'temp',
        value: 1,
      },
    };
  }

  function makeBaseRule(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'Rule 1',
      minInterval: 60,
      isActive: true,
      condition: makeThresholdCondition(),
      ruleActions: [makeSetDataAction()],
      ...overrides,
    };
  }

  // =========================================================
  // CreateRuleDto — basic fields
  // =========================================================
  describe('CreateRuleDto — basic', () => {
    it('should pass with minimal valid input (THRESHOLD + SET_DATA)', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule());
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when name missing', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ name: undefined }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('should fail when minInterval < 60', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ minInterval: 59 }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'minInterval')).toBe(true);
    });

    it('should fail when minInterval > 2592000', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ minInterval: 2_592_001 }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'minInterval')).toBe(true);
    });

    it('should fail when userId is not numeric', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ userId: 'abc' }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });
  });

  // =========================================================
  // CreateRuleDto — condition discriminator (5 types)
  // =========================================================
  describe('CreateRuleDto — condition discriminator', () => {
    it('should validate THRESHOLD condition', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule());
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate ONCE condition', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ condition: makeOnceCondition() }));
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate SCHEDULE_DAILY condition', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          condition: {
            type: RuleConditionTypeEnum.SCHEDULE_DAILY,
            startTime: new Date(Date.now() + 86_400_000).toISOString(),
            timeZone: 'Asia/Tokyo',
          },
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate SCHEDULE_WEEKLY condition', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          condition: {
            type: RuleConditionTypeEnum.SCHEDULE_WEEKLY,
            startTime: new Date(Date.now() + 86_400_000).toISOString(),
            timeZone: 'Asia/Tokyo',
            days: ['MONDAY', 'WEDNESDAY'],
          },
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate SCHEDULE_MONTHLY condition', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          condition: {
            type: RuleConditionTypeEnum.SCHEDULE_MONTHLY,
            startTime: new Date(Date.now() + 86_400_000).toISOString(),
            timeZone: 'Asia/Tokyo',
            days: [1, 15, 28],
          },
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail for invalid condition type', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ condition: { type: 'INVALID' } }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'condition')).toBe(true);
    });

    it('should fail when startTime is in the past', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          condition: {
            type: RuleConditionTypeEnum.ONCE,
            startTime: new Date(Date.now() - 60_000).toISOString(),
          },
        }),
      );
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'condition')).toBe(true);
    });
  });

  // =========================================================
  // CreateRuleDto — ruleActions discriminator (4 types)
  // =========================================================
  describe('CreateRuleDto — ruleActions discriminator', () => {
    it('should validate SET_DATA action', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule());
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate NONE action', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [{ actionType: RuleActionTypeEnum.NONE, executionOrder: 0 }],
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate DELAY action', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.DELAY,
              executionOrder: 0,
              actionConfig: { delayTime: 10 },
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate NOTIFICATION action', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.NOTIFICATION,
              executionOrder: 0,
              actionConfig: {
                channel: ChannelNofityEnum.EMAIL,
                target: 'test@example.com',
                content: 'Alert!',
              },
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when ruleActions is empty array', async () => {
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ ruleActions: [] }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'ruleActions')).toBe(true);
    });

    it('should fail when ruleActions exceeds 20 items', async () => {
      const actions = Array.from({ length: 21 }, (_, i) => ({
        actionType: RuleActionTypeEnum.NONE,
        executionOrder: i,
      }));
      const dto = plainToInstance(CreateRuleDto, makeBaseRule({ ruleActions: actions }));
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'ruleActions')).toBe(true);
    });

    it('should fail when executionOrder out of range', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.NONE,
              executionOrder: 9, // max is 8
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'ruleActions')).toBe(true);
    });
  });

  // =========================================================
  // CreateRuleDto — subCondition discriminator (2 types)
  // =========================================================
  describe('CreateRuleDto — subCondition discriminator', () => {
    it('should validate TIME_RANGE subCondition', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.SET_DATA,
              executionOrder: 0,
              subCondition: {
                type: SubConditionTypeEnum.TIME_RANGE,
                from: '09:00',
                to: '17:00',
                tzOffset: 0,
              },
              actionConfig: {
                deviceId: '123',
                scope: TelemetryScopeEnum.TELEMETRY,
                metricName: 'temp',
                value: 1,
              },
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when TIME_RANGE from invalid format', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.SET_DATA,
              executionOrder: 0,
              subCondition: {
                type: SubConditionTypeEnum.TIME_RANGE,
                from: '25:00', // invalid hour
                to: '17:00',
                tzOffset: 0,
              },
              actionConfig: {
                deviceId: '123',
                scope: TelemetryScopeEnum.TELEMETRY,
                metricName: 'temp',
                value: 1,
              },
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'ruleActions')).toBe(true);
    });

    it('should validate THRESHOLD subCondition', async () => {
      const dto = plainToInstance(
        CreateRuleDto,
        makeBaseRule({
          ruleActions: [
            {
              actionType: RuleActionTypeEnum.SET_DATA,
              executionOrder: 0,
              subCondition: {
                type: SubConditionTypeEnum.THRESHOLD,
                deviceId: '123',
                metricName: 'humidity',
                scope: TelemetryScopeEnum.TELEMETRY,
                operator: CompareOperatorEnum.LT,
                value: 50,
              },
              actionConfig: {
                deviceId: '123',
                scope: TelemetryScopeEnum.TELEMETRY,
                metricName: 'temp',
                value: 1,
              },
            },
          ],
        }),
      );
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // ThresholdConditionDto
  // =========================================================
  describe('ThresholdConditionDto', () => {
    it('should pass with valid data', async () => {
      const dto = plainToInstance(ThresholdConditionDto, makeThresholdCondition());
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when deviceId is not numeric', async () => {
      const dto = plainToInstance(ThresholdConditionDto, {
        ...makeThresholdCondition(),
        deviceId: 'abc',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'deviceId')).toBe(true);
    });

    it('should fail when scope invalid', async () => {
      const dto = plainToInstance(ThresholdConditionDto, {
        ...makeThresholdCondition(),
        scope: 'INVALID',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'scope')).toBe(true);
    });

    it('should fail when value exceeds IsSafeObject limits', async () => {
      const dto = plainToInstance(ThresholdConditionDto, {
        ...makeThresholdCondition(),
        value: { big: 'a'.repeat(8 * 1024) },
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'value')).toBe(true);
    });
  });

  // =========================================================
  // GetRulesByUserIdQuery
  // =========================================================
  describe('GetRulesByUserIdQuery', () => {
    it('should pass with empty object', async () => {
      const dto = plainToInstance(GetRulesByUserIdQuery, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with numeric userId', async () => {
      const dto = plainToInstance(GetRulesByUserIdQuery, { userId: '123' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with non-numeric userId', async () => {
      const dto = plainToInstance(GetRulesByUserIdQuery, { userId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });
  });

  // =========================================================
  // RuleMetaDto
  // =========================================================
  describe('RuleMetaDto', () => {
    it('should pass with valid data', async () => {
      const dto = plainToInstance(RuleMetaDto, {
        userId: 'u-1',
        ruleId: 'r-1',
        name: 'Rule 1',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when userId missing', async () => {
      const dto = plainToInstance(RuleMetaDto, { ruleId: 'r-1', name: 'Rule 1' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });

    it('should fail when ruleId missing', async () => {
      const dto = plainToInstance(RuleMetaDto, { userId: 'u-1', name: 'Rule 1' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'ruleId')).toBe(true);
    });
  });
});
