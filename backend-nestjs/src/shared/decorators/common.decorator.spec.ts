import { IsNotUndefinedConstraint } from './common.decorator';

describe('IsNotUndefinedConstraint', () => {
  let constraint: IsNotUndefinedConstraint;

  beforeEach(() => {
    constraint = new IsNotUndefinedConstraint();
  });

  describe('validate', () => {
    it('should return true for null', () => {
      expect(constraint.validate(null)).toBe(true);
    });

    it('should return true for false', () => {
      expect(constraint.validate(false)).toBe(true);
    });

    it('should return true for 0', () => {
      expect(constraint.validate(0)).toBe(true);
    });

    it('should return true for empty string', () => {
      expect(constraint.validate('')).toBe(true);
    });

    it('should return true for empty object', () => {
      expect(constraint.validate({})).toBe(true);
    });

    it('should return true for empty array', () => {
      expect(constraint.validate([])).toBe(true);
    });

    it('should return false for undefined', () => {
      expect(constraint.validate(undefined)).toBe(false);
    });
  });

  describe('defaultMessage', () => {
    it('should return the expected error message', () => {
      expect(constraint.defaultMessage()).toBe('Value cannot be undefined');
    });
  });
});
