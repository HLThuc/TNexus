import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IsSafeObject } from './is-safe-object.decorator';

// ---------------------------------------------------------------
// Test DTOs using the decorator
// ---------------------------------------------------------------
class SafeObjectDto {
  @IsSafeObject()
  data!: unknown;
}

class SafeObjectCustomDto {
  @IsSafeObject(2, 5, 1, 10) // maxDepth=2, maxKeys=5, maxKB=1, maxKeyLength=10
  data!: unknown;
}

describe('IsSafeObject decorator', () => {
  async function validateData(
    data: unknown,
    dtoClass: typeof SafeObjectDto | typeof SafeObjectCustomDto = SafeObjectDto,
  ) {
    // Avoid plainToInstance deep-clone (breaks on circular refs).
    // Assign directly to instance instead.
    const dto = new dtoClass();
    dto.data = data;
    return validate(dto);
  }

  // =========================================================
  // null / undefined / primitive
  // =========================================================
  describe('primitive values', () => {
    it('should pass for null', async () => {
      const errors = await validateData(null);
      expect(errors).toHaveLength(0);
    });

    it('should pass for undefined', async () => {
      const errors = await validateData(undefined);
      expect(errors).toHaveLength(0);
    });

    it('should pass for short string', async () => {
      const errors = await validateData('hello');
      expect(errors).toHaveLength(0);
    });

    it('should pass for number', async () => {
      const errors = await validateData(42);
      expect(errors).toHaveLength(0);
    });

    it('should pass for boolean', async () => {
      const errors = await validateData(true);
      expect(errors).toHaveLength(0);
    });

    it('should fail for string exceeding maxKB', async () => {
      // 8KB string > default 7KB
      const bigString = 'a'.repeat(8 * 1024);
      const errors = await validateData(bigString);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('data');
    });
  });

  // =========================================================
  // plain object — valid
  // =========================================================
  describe('plain object — valid', () => {
    it('should pass for simple flat object', async () => {
      const errors = await validateData({ a: 1, b: 'x', c: true });
      expect(errors).toHaveLength(0);
    });

    it('should pass for nested object within depth', async () => {
      const errors = await validateData({ a: { b: { c: { d: 1 } } } });
      expect(errors).toHaveLength(0);
    });

    it('should pass for empty object', async () => {
      const errors = await validateData({});
      expect(errors).toHaveLength(0);
    });

    it('should pass for array of primitives', async () => {
      const errors = await validateData({ items: [1, 2, 3] });
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // plain object — invalid: depth
  // =========================================================
  describe('plain object — depth limit', () => {
    it('should fail when depth exceeds maxDepth (default 5)', async () => {
      // depth 6: {a:{b:{c:{d:{e:{f:1}}}}}}
      const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
      const errors = await validateData(deep);
      expect(errors).toHaveLength(1);
    });

    it('should pass when depth equals maxDepth (default 5)', async () => {
      // depth 5: {a:{b:{c:{d:{e:1}}}}}
      const ok = { a: { b: { c: { d: { e: 1 } } } } };
      const errors = await validateData(ok);
      expect(errors).toHaveLength(0);
    });

    it('should respect custom maxDepth', async () => {
      const dto = plainToInstance(SafeObjectCustomDto, { data: { a: { b: { c: 1 } } } });
      const errors = await validate(dto);
      expect(errors).toHaveLength(1); // depth 3 > maxDepth 2
    });
  });

  // =========================================================
  // plain object — invalid: key count
  // =========================================================
  describe('plain object — key count limit', () => {
    it('should fail when total keys exceed maxKeys (default 200)', async () => {
      const data: Record<string, number> = {};
      for (let i = 0; i < 201; i++) data[`k${i}`] = i;
      const errors = await validateData(data);
      expect(errors).toHaveLength(1);
    });

    it('should pass at exactly maxKeys', async () => {
      const data: Record<string, number> = {};
      for (let i = 0; i < 200; i++) data[`k${i}`] = i;
      const errors = await validateData(data);
      expect(errors).toHaveLength(0);
    });

    it('should count nested keys toward total and fail when exceeding maxKeys', async () => {
      // 100 top + 1 (nested) + 100 nested = 201 > 200 -> fail
      const data: Record<string, unknown> = {};
      for (let i = 0; i < 100; i++) data[`k${i}`] = i;
      const nested: Record<string, number> = {};
      for (let i = 0; i < 100; i++) nested[`n${i}`] = i;
      data.nested = nested;

      const errors = await validateData(data);
      expect(errors).toHaveLength(1);
    });

    it('should pass when nested keys total exactly maxKeys', async () => {
      // 100 top + 1 (nested) + 99 nested = 200 (ok)
      const data: Record<string, unknown> = {};
      for (let i = 0; i < 100; i++) data[`k${i}`] = i;
      const nested: Record<string, number> = {};
      for (let i = 0; i < 99; i++) nested[`n${i}`] = i;
      data.nested = nested;

      const errors = await validateData(data);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // plain object — invalid: key length
  // =========================================================
  describe('plain object — key length limit', () => {
    it('should fail when key length exceeds maxKeyLength (default 64)', async () => {
      const data = { ['k'.repeat(65)]: 1 };
      const errors = await validateData(data);
      expect(errors).toHaveLength(1);
    });

    it('should pass at exactly maxKeyLength', async () => {
      const data = { ['k'.repeat(64)]: 1 };
      const errors = await validateData(data);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // plain object — invalid: byte size
  // =========================================================
  describe('plain object — byte size limit', () => {
    it('should fail when JSON size exceeds maxKB (default 7KB)', async () => {
      const data = { big: 'a'.repeat(8 * 1024) };
      const errors = await validateData(data);
      expect(errors).toHaveLength(1);
    });

    it('should pass when JSON size within maxKB', async () => {
      const data = { small: 'a'.repeat(100) };
      const errors = await validateData(data);
      expect(errors).toHaveLength(0);
    });

    it('should fail for circular reference (JSON.stringify throws)', async () => {
      const circular: Record<string, unknown> = { a: 1 };
      circular.self = circular;
      const errors = await validateData(circular);
      expect(errors).toHaveLength(1);
    });
  });

  // =========================================================
  // default message
  // =========================================================
  describe('default message', () => {
    it('should include limits in error message', async () => {
      const data: Record<string, number> = {};
      for (let i = 0; i < 201; i++) data[`k${i}`] = i;
      const errors = await validateData(data);

      expect(errors[0].constraints?.isSafeObject).toContain('7KB');
      expect(errors[0].constraints?.isSafeObject).toContain('200 keys');
      expect(errors[0].constraints?.isSafeObject).toContain('5 levels');
      expect(errors[0].constraints?.isSafeObject).toContain('64 characters');
    });
  });
});
