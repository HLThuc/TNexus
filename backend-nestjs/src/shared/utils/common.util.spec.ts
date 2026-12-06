import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { IsNotEmpty, IsNumber, IsString } from 'class-validator';
import { DataTypeEnum } from '../data/common.enum';
import {
  delay,
  getDataType,
  getLocalTime,
  isEnumGuard,
  isJsonb,
  isNullableJsonb,
  isPlainObject,
  parseDataType,
  sleep,
  validateInstance,
} from './common.util';

// ---------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------
class SampleDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsNumber()
  age!: number;
}

describe('common.util', () => {
  // =========================================================
  // isPlainObject
  // =========================================================
  describe('isPlainObject', () => {
    it('should return true for object literal', () => {
      expect(isPlainObject({ a: 1 })).toBe(true);
    });

    it('should return true for empty object', () => {
      expect(isPlainObject({})).toBe(true);
    });

    it('should return false for null', () => {
      expect(isPlainObject(null)).toBe(false);
    });

    it('should return false for array', () => {
      expect(isPlainObject([1, 2])).toBe(false);
    });

    it('should return false for Buffer', () => {
      expect(isPlainObject(Buffer.from('x'))).toBe(false);
    });

    it('should return false for Date', () => {
      expect(isPlainObject(new Date())).toBe(false);
    });

    it('should return false for primitive', () => {
      expect(isPlainObject('str')).toBe(false);
      expect(isPlainObject(1)).toBe(false);
      expect(isPlainObject(true)).toBe(false);
      expect(isPlainObject(undefined)).toBe(false);
    });

    it('should return true for class instance with plain shape', () => {
      class Foo {
        a = 1;
      }
      expect(isPlainObject(new Foo())).toBe(true);
    });
  });

  // =========================================================
  // isJsonb / isNullableJsonb
  // =========================================================
  describe('isJsonb', () => {
    it('should return true for plain object', () => {
      expect(isJsonb({ a: 1 })).toBe(true);
    });

    it('should return true for primitive types', () => {
      expect(isJsonb('str')).toBe(true);
      expect(isJsonb(1)).toBe(true);
      expect(isJsonb(true)).toBe(true);
      expect(isJsonb(BigInt(1))).toBe(true);
    });

    it('should return false for null', () => {
      expect(isJsonb(null)).toBe(false);
    });

    it('should return false for array', () => {
      expect(isJsonb([1])).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isJsonb(undefined)).toBe(false);
    });
  });

  describe('isNullableJsonb', () => {
    it('should return true for null', () => {
      expect(isNullableJsonb(null)).toBe(true);
    });

    it('should return true for values accepted by isJsonb', () => {
      expect(isNullableJsonb({ a: 1 })).toBe(true);
      expect(isNullableJsonb('str')).toBe(true);
      expect(isNullableJsonb(1)).toBe(true);
      expect(isNullableJsonb(true)).toBe(true);
      expect(isNullableJsonb(BigInt(1))).toBe(true);
    });

    it('should return false for array', () => {
      expect(isNullableJsonb([1])).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isNullableJsonb(undefined)).toBe(false);
    });
  });

  // =========================================================
  // delay / sleep
  // =========================================================
  describe('delay / sleep', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('delay should resolve after given ms', async () => {
      const promise = delay(1000);
      jest.advanceTimersByTime(1000);
      await expect(promise).resolves.toBeUndefined();
    });

    it('sleep should resolve after given ms', async () => {
      const promise = sleep(500);
      jest.advanceTimersByTime(500);
      await expect(promise).resolves.toBeUndefined();
    });

    it('should NOT resolve before the timer fires', async () => {
      let resolved = false;
      const promise = delay(1000).then(() => {
        resolved = true;
      });
      jest.advanceTimersByTime(999);
      await Promise.resolve();
      expect(resolved).toBe(false);
      jest.advanceTimersByTime(1);
      await promise;
      expect(resolved).toBe(true);
    });
  });

  // =========================================================
  // getDataType
  // =========================================================
  describe('getDataType', () => {
    it('should return BOOLEAN for boolean', () => {
      expect(getDataType(true)).toBe(DataTypeEnum.BOOLEAN);
    });

    it('should return STRING for string', () => {
      expect(getDataType('x')).toBe(DataTypeEnum.STRING);
    });

    it('should return INT for integer number', () => {
      expect(getDataType(42)).toBe(DataTypeEnum.INT);
    });

    it('should return DOUBLE for float number', () => {
      expect(getDataType(1.5)).toBe(DataTypeEnum.DOUBLE);
    });

    it('should return JSON for array', () => {
      expect(getDataType([1, 2])).toBe(DataTypeEnum.JSON);
    });

    it('should return JSON for plain object', () => {
      expect(getDataType({ a: 1 })).toBe(DataTypeEnum.JSON);
    });

    it('should return NULL for null', () => {
      expect(getDataType(null)).toBe(DataTypeEnum.NULL);
    });

    it('should throw for undefined', () => {
      expect(() => getDataType(undefined)).toThrow(InternalServerErrorException);
    });

    it('should throw for function', () => {
      expect(() => getDataType(() => 1)).toThrow(InternalServerErrorException);
    });
  });

  // =========================================================
  // parseDataType
  // =========================================================
  describe('parseDataType', () => {
    it('should return string as-is for STRING', () => {
      expect(parseDataType('abc', DataTypeEnum.STRING)).toBe('abc');
    });

    it('should return true for BOOLEAN when "true"', () => {
      expect(parseDataType('true', DataTypeEnum.BOOLEAN)).toBe(true);
    });

    it('should return true for BOOLEAN when boolean true', () => {
      expect(parseDataType(true, DataTypeEnum.BOOLEAN)).toBe(true);
    });

    it('should return false for BOOLEAN when "false"', () => {
      expect(parseDataType('false', DataTypeEnum.BOOLEAN)).toBe(false);
    });

    it('should return number for DOUBLE / INT', () => {
      expect(parseDataType('42', DataTypeEnum.INT)).toBe(42);
      expect(parseDataType('1.5', DataTypeEnum.DOUBLE)).toBe(1.5);
    });

    it('should parse JSON for JSON type', () => {
      const result = parseDataType('{"a":1}', DataTypeEnum.JSON);
      expect(result).toEqual({ a: 1 });
    });

    it('should return "" when JSON parse fails', () => {
      const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      expect(parseDataType('not-json', DataTypeEnum.JSON)).toBe('');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('should return "" for unhandled DataTypeEnum', () => {
      expect(parseDataType('x', DataTypeEnum.NULL)).toBe('');
    });
  });

  // =========================================================
  // validateInstance
  // =========================================================
  describe('validateInstance', () => {
    it('should throw when plain is not an object', () => {
      expect(() => validateInstance(SampleDto, 'string')).toThrow(BadRequestException);
    });

    it('should return instance when valid', () => {
      // SampleDto has no validation decorators -> passes
      const result = validateInstance(SampleDto, { name: 'x', age: 1 });
      expect(result).toBeInstanceOf(SampleDto);
      expect(result.name).toBe('x');
      expect(result.age).toBe(1);
    });
  });

  // =========================================================
  // isEnumGuard
  // =========================================================
  describe('isEnumGuard', () => {
    enum TestEnum {
      A = 'A',
      B = 'B',
    }

    it('should return true for enum value', () => {
      expect(isEnumGuard('A', TestEnum)).toBe(true);
    });

    it('should return false for non-enum value', () => {
      expect(isEnumGuard('C', TestEnum)).toBe(false);
    });
  });

  // =========================================================
  // getLocalTime
  // =========================================================
  describe('getLocalTime', () => {
    // 2024-01-15T12:34:00Z (Monday)
    const utcDate = '2024-01-15T12:34:00Z';

    it('should return local date parts in UTC', () => {
      const result = getLocalTime(utcDate, 'UTC');

      expect(result.day).toBe(15);
      expect(result.hour).toBe(12);
      expect(result.minute).toBe(34);
      expect(result.weekday).toBe('MONDAY');
    });

    it('should respect timezone offset (Asia/Tokyo = UTC+9)', () => {
      const result = getLocalTime(utcDate, 'Asia/Tokyo');

      // 12:34 UTC -> 21:34 JST, same day
      expect(result.hour).toBe(21);
      expect(result.minute).toBe(34);
      expect(result.day).toBe(15);
    });

    it('should cross day boundary when timezone differs', () => {
      // 2024-01-15T23:30:00Z -> 2024-01-16T08:30 JST
      const result = getLocalTime('2024-01-15T23:30:00Z', 'Asia/Tokyo');

      expect(result.day).toBe(16);
      expect(result.hour).toBe(8);
      expect(result.minute).toBe(30);
    });

    it('should handle midnight correctly (hour24 -> 0)', () => {
      const result = getLocalTime('2024-01-15T00:00:00Z', 'UTC');
      expect(result.hour).toBe(0);
      expect(result.minute).toBe(0);
    });
  });
});
