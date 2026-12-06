import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IsTimeZone } from './is-timezone.decorator';

// ---------------------------------------------------------------
// Test DTO
// ---------------------------------------------------------------
class TimeZoneDto {
  @IsTimeZone()
  timeZone!: unknown;
}

describe('IsTimeZone decorator', () => {
  async function validateValue(value: unknown) {
    const dto = plainToInstance(TimeZoneDto, { timeZone: value });
    return validate(dto);
  }

  // =========================================================
  // valid IANA timezones
  // =========================================================
  describe('valid IANA timezones', () => {
    it.each(['UTC', 'Asia/Tokyo', 'America/New_York', 'Europe/London', 'Asia/Ho_Chi_Minh'])(
      'should pass for "%s"',
      async (tz) => {
        const errors = await validateValue(tz);
        expect(errors).toHaveLength(0);
      },
    );
  });

  // =========================================================
  // invalid timezones
  // =========================================================
  describe('invalid timezones', () => {
    it('should fail for unknown timezone', async () => {
      const errors = await validateValue('Invalid/Zone');
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('timeZone');
      expect(errors[0].constraints?.isTimeZone).toBe('timeZone must be a valid IANA timezone');
    });

    it('should fail for empty string', async () => {
      const errors = await validateValue('');
      expect(errors).toHaveLength(1);
    });

    it('should pass for case-mismatched timezone (Intl normalizes case)', async () => {
      // Intl.DateTimeFormat accepts case-insensitive IANA names
      const errors = await validateValue('asia/tokyo');
      expect(errors).toHaveLength(0);
    });

    it('should fail for arbitrary string', async () => {
      const errors = await validateValue('not-a-timezone');
      expect(errors).toHaveLength(1);
    });
  });

  // =========================================================
  // non-string input
  // =========================================================
  describe('non-string input', () => {
    it('should fail for number', async () => {
      const errors = await validateValue(123);
      expect(errors).toHaveLength(1);
    });

    it('should fail for boolean', async () => {
      const errors = await validateValue(true);
      expect(errors).toHaveLength(1);
    });

    it('should fail for object', async () => {
      const errors = await validateValue({});
      expect(errors).toHaveLength(1);
    });

    it('should fail for array', async () => {
      const errors = await validateValue(['UTC']);
      expect(errors).toHaveLength(1);
    });

    it('should fail for null', async () => {
      const errors = await validateValue(null);
      expect(errors).toHaveLength(1);
    });

    it('should fail for undefined', async () => {
      const errors = await validateValue(undefined);
      expect(errors).toHaveLength(1);
    });
  });

  // =========================================================
  // Intl.supportedValuesOf throws (runtime fallback)
  // =========================================================
  describe('Intl.DateTimeFormat throw fallback', () => {
    it('should return false when Intl.DateTimeFormat throws', async () => {
      const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
        throw new RangeError('invalid timezone');
      });

      const errors = await validateValue('UTC');

      expect(errors).toHaveLength(1);
      spy.mockRestore();
    });
  });
});
