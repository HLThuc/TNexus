import { OrderByEnum } from '@/shared/data/common.enum';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DeleteTelemetryDto,
  GetTelemetryDto,
  GetTelemetryHistoryDto,
  SaveTelemetryDto,
  TelemetryBufferDto,
  TelemetryHistorySingleDto,
} from './telemetry.dto';

describe('Telemetry DTOs', () => {
  // =========================================================
  // SaveTelemetryDto
  // =========================================================
  describe('SaveTelemetryDto', () => {
    it('should pass with valid data object', async () => {
      const dto = plainToInstance(SaveTelemetryDto, { data: { temp: 25 } });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when data missing', async () => {
      const dto = plainToInstance(SaveTelemetryDto, {});
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data is empty object', async () => {
      const dto = plainToInstance(SaveTelemetryDto, { data: {} });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data is not object', async () => {
      const dto = plainToInstance(SaveTelemetryDto, { data: 'string' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });
  });

  // =========================================================
  // GetTelemetryDto — @Transform
  // =========================================================
  describe('GetTelemetryDto — transform', () => {
    it('should split comma-separated string into array', () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: 'temp,humidity' });
      expect(dto.metricName).toEqual(['temp', 'humidity']);
    });

    it('should trim whitespace after split', () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: 'temp , humidity' });
      expect(dto.metricName).toEqual(['temp', 'humidity']);
    });

    it('should wrap single string into array', () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: 'temp' });
      expect(dto.metricName).toEqual(['temp']);
    });

    it('should keep array as-is', () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: ['a', 'b'] });
      expect(dto.metricName).toEqual(['a', 'b']);
    });

    it('should pass validation when metricName omitted (optional)', async () => {
      const dto = plainToInstance(GetTelemetryDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when metricName is empty array', async () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: [] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });

    it('should fail when metricName item exceeds 64 chars', async () => {
      const dto = plainToInstance(GetTelemetryDto, { metricName: ['a'.repeat(65)] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });
  });

  // =========================================================
  // DeleteTelemetryDto — @Transform + required
  // =========================================================
  describe('DeleteTelemetryDto — transform + required', () => {
    it('should split comma-separated string into array', () => {
      const dto = plainToInstance(DeleteTelemetryDto, { metricName: 'a,b,c' });
      expect(dto.metricName).toEqual(['a', 'b', 'c']);
    });

    it('should wrap single string into array', () => {
      const dto = plainToInstance(DeleteTelemetryDto, { metricName: 'temp' });
      expect(dto.metricName).toEqual(['temp']);
    });

    it('should pass with non-empty array', async () => {
      const dto = plainToInstance(DeleteTelemetryDto, { metricName: ['temp'] });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when metricName missing', async () => {
      const dto = plainToInstance(DeleteTelemetryDto, {});
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });

    it('should fail when metricName is empty array', async () => {
      const dto = plainToInstance(DeleteTelemetryDto, { metricName: [] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });
  });

  // =========================================================
  // GetTelemetryHistoryDto
  // =========================================================
  describe('GetTelemetryHistoryDto', () => {
    const base = { startTs: 1000, endTs: 2000 };

    it('should convert string startTs/endTs to number', () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { startTs: '1000', endTs: '2000' });
      expect(dto.startTs).toBe(1000);
      expect(dto.endTs).toBe(2000);
    });

    it('should pass with valid input', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, base);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when startTs missing', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { endTs: 2000 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'startTs')).toBe(true);
    });

    it('should fail when endTs missing', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { startTs: 1000 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'endTs')).toBe(true);
    });

    it('should fail when startTs exceeds max', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, {
        startTs: 10_000_000_000_000,
        endTs: 2000,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'startTs')).toBe(true);
    });

    it('should fail when limit > 200', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { ...base, limit: 201 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should convert limit string to number', () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { ...base, limit: '50' });
      expect(dto.limit).toBe(50);
    });

    it('should pass with valid orderBy', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { ...base, orderBy: OrderByEnum.ASC });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid orderBy', async () => {
      const dto = plainToInstance(GetTelemetryHistoryDto, { ...base, orderBy: 'INVALID' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'orderBy')).toBe(true);
    });
  });

  // =========================================================
  // TelemetryHistorySingleDto
  // =========================================================
  describe('TelemetryHistorySingleDto', () => {
    it('should pass with valid timestamp and value', async () => {
      const dto = plainToInstance(TelemetryHistorySingleDto, { timestamp: 1000, value: 25 });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass when value is null (defined, not undefined)', async () => {
      const dto = plainToInstance(TelemetryHistorySingleDto, { timestamp: 1000, value: null });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when value is undefined', async () => {
      const dto = plainToInstance(TelemetryHistorySingleDto, { timestamp: 1000 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'value')).toBe(true);
    });

    it('should fail when timestamp < 1', async () => {
      const dto = plainToInstance(TelemetryHistorySingleDto, { timestamp: 0, value: 25 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timestamp')).toBe(true);
    });
  });

  // =========================================================
  // TelemetryBufferDto
  // =========================================================
  describe('TelemetryBufferDto', () => {
    const valid = {
      deviceId: 'dev-1',
      timestamp: 1000,
      metricName: 'temp',
      value: '25',
    };

    it('should pass with valid input', async () => {
      const dto = plainToInstance(TelemetryBufferDto, valid);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should convert timestamp string to number', () => {
      const dto = plainToInstance(TelemetryBufferDto, { ...valid, timestamp: '1000' });
      expect(dto.timestamp).toBe(1000);
    });

    it('should fail when deviceId missing', async () => {
      const dto = plainToInstance(TelemetryBufferDto, { ...valid, deviceId: undefined });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'deviceId')).toBe(true);
    });

    it('should fail when timestamp < 1', async () => {
      const dto = plainToInstance(TelemetryBufferDto, { ...valid, timestamp: 0 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timestamp')).toBe(true);
    });

    it('should fail when metricName missing', async () => {
      const dto = plainToInstance(TelemetryBufferDto, { ...valid, metricName: undefined });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });

    it('should fail when value missing', async () => {
      const dto = plainToInstance(TelemetryBufferDto, { ...valid, value: undefined });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'value')).toBe(true);
    });
  });
});
