import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IsFuture, IsFutureConstraint } from './is-future.decorator';

// ---------------------------------------------------------------
// Test DTO using the decorator
// ---------------------------------------------------------------
class FutureDateDto {
  @IsFuture()
  scheduledAt!: unknown;
}

describe('IsFutureConstraint', () => {
  let constraint: IsFutureConstraint;

  beforeEach(() => {
    constraint = new IsFutureConstraint();
  });

  // =========================================================
  // invalid input types -> false
  // =========================================================
  describe('invalid input types', () => {
    it('should return false for null', () => {
      expect(constraint.validate(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(constraint.validate(undefined)).toBe(false);
    });

    it('should return false for boolean', () => {
      expect(constraint.validate(true)).toBe(false);
    });

    it('should return false for object', () => {
      expect(constraint.validate({})).toBe(false);
    });

    it('should return false for array', () => {
      expect(constraint.validate([])).toBe(false);
    });

    it('should return false for empty string', () => {
      expect(constraint.validate('')).toBe(false);
    });

    it('should return false for NaN number', () => {
      expect(constraint.validate(NaN)).toBe(false);
    });
  });

  // =========================================================
  // invalid date -> false
  // =========================================================
  describe('invalid date', () => {
    it('should return false for non-date string', () => {
      expect(constraint.validate('not-a-date')).toBe(false);
    });

    it('should return false for non-date number string', () => {
      expect(constraint.validate('abc123')).toBe(false);
    });

    it('should return false for invalid Date instance', () => {
      expect(constraint.validate(new Date('invalid'))).toBe(false);
    });
  });

  // =========================================================
  // past / present -> false
  // =========================================================
  describe('past and present dates', () => {
    it('should return false for past Date', () => {
      const past = new Date(Date.now() - 60_000);
      expect(constraint.validate(past)).toBe(false);
    });

    it('should return false for past ISO string', () => {
      const past = new Date(Date.now() - 60_000).toISOString();
      expect(constraint.validate(past)).toBe(false);
    });

    it('should return false for past timestamp number', () => {
      expect(constraint.validate(Date.now() - 60_000)).toBe(false);
    });

    it('should return false for current time (not strictly future)', () => {
      const now = Date.now();
      // Using same value as Date.now() would race; use Date constructed just before check
      // A "now" timestamp is <= Date.now() at validate time, so must be false
      expect(constraint.validate(now)).toBe(false);
    });
  });

  // =========================================================
  // future -> true
  // =========================================================
  describe('future dates', () => {
    it('should return true for future Date', () => {
      const future = new Date(Date.now() + 60_000);
      expect(constraint.validate(future)).toBe(true);
    });

    it('should return true for future ISO string', () => {
      const future = new Date(Date.now() + 60_000).toISOString();
      expect(constraint.validate(future)).toBe(true);
    });

    it('should return true for future timestamp number', () => {
      expect(constraint.validate(Date.now() + 60_000)).toBe(true);
    });

    it('should return true for far future date', () => {
      expect(constraint.validate(new Date('2099-12-31T23:59:59Z'))).toBe(true);
    });
  });

  // =========================================================
  // defaultMessage
  // =========================================================
  describe('defaultMessage', () => {
    it('should include property name in message', () => {
      const args = { property: 'scheduledAt' } as never;
      expect(constraint.defaultMessage(args)).toBe('scheduledAt must be in the future');
    });
  });
});

// ---------------------------------------------------------------
// Integration via DTO
// ---------------------------------------------------------------
describe('IsFuture decorator (via DTO)', () => {
  async function validateDto(scheduledAt: unknown) {
    const dto = plainToInstance(FutureDateDto, { scheduledAt });
    return validate(dto);
  }

  it('should pass for future date', async () => {
    const errors = await validateDto(new Date(Date.now() + 60_000));
    expect(errors).toHaveLength(0);
  });

  it('should fail for past date', async () => {
    const errors = await validateDto(new Date(Date.now() - 60_000));
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('scheduledAt');
    expect(errors[0].constraints?.isFuture).toBe('scheduledAt must be in the future');
  });

  it('should fail for non-date string', async () => {
    const errors = await validateDto('not-a-date');
    expect(errors).toHaveLength(1);
  });
});
