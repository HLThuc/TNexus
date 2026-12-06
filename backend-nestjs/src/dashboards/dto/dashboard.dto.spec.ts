import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DashboardButtonEnum, DashboardTargetScope, DashboardTargetWithoutRpcScope } from '../constants/dashboard.data';
import { CreateDashboardDto, ListDashboardDto, UpdateDashboardDto } from './dashboard.dto';

describe('Dashboard DTOs', () => {
  // =========================================================
  // Helpers
  // =========================================================
  function makeWidget(type: DashboardButtonEnum, target: Record<string, unknown>): Record<string, unknown> {
    return {
      type,
      name: 'widget-1',
      layout: { x: 0, y: 0, width: 1, height: 1 },
      target,
    };
  }

  function makeTarget(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      deviceId: 'dev-1',
      metricName: 'temp',
      scope: DashboardTargetWithoutRpcScope.TELEMETRY,
      ...overrides,
    };
  }

  // =========================================================
  // CreateDashboardDto — basic fields
  // =========================================================
  describe('CreateDashboardDto — basic', () => {
    const base = { name: 'Dash 1', isCustom: false, isDefault: false };

    it('should pass with minimal valid input', async () => {
      const dto = plainToInstance(CreateDashboardDto, base);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when name missing', async () => {
      const dto = plainToInstance(CreateDashboardDto, { isCustom: false, isDefault: false });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('should fail when name exceeds 150 chars', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, name: 'a'.repeat(151) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('should fail when isCustom missing', async () => {
      const dto = plainToInstance(CreateDashboardDto, { name: 'x', isDefault: false });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'isCustom')).toBe(true);
    });

    it('should fail when userId is not numeric string', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, userId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });

    it('should pass with numeric userId', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, userId: '123' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // CreateDashboardDto — customHtml conditional
  // =========================================================
  describe('CreateDashboardDto — customHtml conditional', () => {
    const base = { name: 'Dash', isDefault: false };

    it('should NOT require customHtml when isCustom=true (optional)', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, isCustom: true });
      const errors = await validate(dto);
      // @IsOptional() skips validation when customHtml is undefined
      expect(errors.some((e) => e.property === 'customHtml')).toBe(false);
    });

    it('should pass with customHtml when isCustom=true', async () => {
      const dto = plainToInstance(CreateDashboardDto, {
        ...base,
        isCustom: true,
        customHtml: '<div>hi</div>',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when customHtml exceeds 1MB', async () => {
      const dto = plainToInstance(CreateDashboardDto, {
        ...base,
        isCustom: true,
        customHtml: 'a'.repeat(1024 * 1024 + 1),
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'customHtml')).toBe(true);
    });

    it('should skip customHtml validation when isCustom=false', async () => {
      const dto = plainToInstance(CreateDashboardDto, {
        ...base,
        isCustom: false,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'customHtml')).toBe(false);
    });
  });

  // =========================================================
  // CreateDashboardDto — presetConfig conditional
  // =========================================================
  describe('CreateDashboardDto — presetConfig conditional', () => {
    const base = { name: 'Dash', isCustom: false, isDefault: false };

    it('should pass with presetConfig when isCustom=false', async () => {
      const dto = plainToInstance(CreateDashboardDto, {
        ...base,
        presetConfig: [makeWidget(DashboardButtonEnum.VALUE_TABLE, makeTarget())],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when presetConfig exceeds 20 items', async () => {
      const widgets = Array.from({ length: 21 }, () => makeWidget(DashboardButtonEnum.VALUE_TABLE, makeTarget()));
      const dto = plainToInstance(CreateDashboardDto, { ...base, presetConfig: widgets });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'presetConfig')).toBe(true);
    });

    it('should pass with presetConfig=null', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, presetConfig: null });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when presetConfig item has invalid type (discriminator)', async () => {
      const badWidget = { ...makeWidget(DashboardButtonEnum.VALUE_TABLE, makeTarget()), type: 'INVALID' };
      const dto = plainToInstance(CreateDashboardDto, { ...base, presetConfig: [badWidget] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'presetConfig')).toBe(true);
    });

    it('should fail when widget layout is invalid', async () => {
      const badWidget = {
        ...makeWidget(DashboardButtonEnum.VALUE_TABLE, makeTarget()),
        layout: { x: -1, y: 0, width: 1, height: 1 },
      };
      const dto = plainToInstance(CreateDashboardDto, { ...base, presetConfig: [badWidget] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'presetConfig')).toBe(true);
    });

    it('should fail when widget target is invalid', async () => {
      const badWidget = makeWidget(DashboardButtonEnum.VALUE_TABLE, { deviceId: 'dev-1' }); // missing metricName, scope
      const dto = plainToInstance(CreateDashboardDto, { ...base, presetConfig: [badWidget] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'presetConfig')).toBe(true);
    });

    it('should pass with empty customHtml string when isCustom=true', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, isCustom: true, customHtml: '' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with null customHtml when isCustom=true', async () => {
      const dto = plainToInstance(CreateDashboardDto, { ...base, isCustom: true, customHtml: null });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // Widget discriminator — all 7 types
  // =========================================================
  describe('Widget discriminator', () => {
    const base = { name: 'Dash', isCustom: false, isDefault: false };

    it.each([
      [
        DashboardButtonEnum.TOGGLE_BUTTON,
        makeTarget({ onValue: 1, offValue: 0, scope: DashboardTargetWithoutRpcScope.TELEMETRY }),
      ],
      [
        DashboardButtonEnum.SINGLE_PRESS_BUTTON,
        makeTarget({ actionPressValue: 1, scope: DashboardTargetScope.TELEMETRY }),
      ],
      [
        DashboardButtonEnum.SWITCH_BUTTON,
        makeTarget({ onValue: 1, offValue: 0, scope: DashboardTargetWithoutRpcScope.TELEMETRY }),
      ],
      [DashboardButtonEnum.SIGNAL_LED, makeTarget({ ledOnValue: 1, scope: DashboardTargetWithoutRpcScope.TELEMETRY })],
      [
        DashboardButtonEnum.TEXT_SWITCH,
        makeTarget({
          scope: DashboardTargetWithoutRpcScope.TELEMETRY,
          leftText: 'ON',
          rightText: 'OFF',
          leftValue: 1,
          rightValue: 0,
        }),
      ],
      [DashboardButtonEnum.VALUE_TABLE, makeTarget()],
      [DashboardButtonEnum.SEND_VALUE, makeTarget({ sendValue: 1, scope: DashboardTargetScope.TELEMETRY })],
    ])('should validate %s widget', async (type, target) => {
      const dto = plainToInstance(CreateDashboardDto, {
        ...base,
        presetConfig: [makeWidget(type, target)],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // UpdateDashboardDto
  // =========================================================
  describe('UpdateDashboardDto', () => {
    it('should pass with empty object (all optional)', async () => {
      const dto = plainToInstance(UpdateDashboardDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with name only', async () => {
      const dto = plainToInstance(UpdateDashboardDto, { name: 'new' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when userId is not numeric string', async () => {
      const dto = plainToInstance(UpdateDashboardDto, { userId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });

    it('should NOT require customHtml when isCustom=true (optional)', async () => {
      const dto = plainToInstance(UpdateDashboardDto, { isCustom: true });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'customHtml')).toBe(false);
    });

    it('should pass customHtml when isCustom=true', async () => {
      const dto = plainToInstance(UpdateDashboardDto, { isCustom: true, customHtml: '<div/>' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass presetConfig when isCustom=false', async () => {
      const dto = plainToInstance(UpdateDashboardDto, {
        isCustom: false,
        presetConfig: [makeWidget(DashboardButtonEnum.VALUE_TABLE, makeTarget())],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // ListDashboardDto
  // =========================================================
  describe('ListDashboardDto', () => {
    it('should pass with empty object', async () => {
      const dto = plainToInstance(ListDashboardDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with valid fields', async () => {
      const dto = plainToInstance(ListDashboardDto, { lastId: '5', limit: 10, keyword: 'foo' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should convert limit string to number', () => {
      const dto = plainToInstance(ListDashboardDto, { limit: '10' });
      expect(dto.limit).toBe(10);
    });

    it('should fail when limit < 1', async () => {
      const dto = plainToInstance(ListDashboardDto, { limit: 0 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should fail when limit > 100', async () => {
      const dto = plainToInstance(ListDashboardDto, { limit: 101 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should fail when keyword exceeds 150 chars', async () => {
      const dto = plainToInstance(ListDashboardDto, { keyword: 'a'.repeat(151) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'keyword')).toBe(true);
    });
  });
});
