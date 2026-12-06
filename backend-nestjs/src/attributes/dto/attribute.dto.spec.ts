// src/attributes/dto/attribute.dto.spec.ts
import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DeleteAttributeDto, GetAttributeDto, GetSetAttDto, SaveAttributeDto } from './attribute.dto';

describe('Attribute DTOs', () => {
  // =========================================================
  // SaveAttributeDto
  // =========================================================
  describe('SaveAttributeDto', () => {
    it('should pass with valid data object', async () => {
      const dto = plainToInstance(SaveAttributeDto, { data: { status: 'ok', count: 5 } });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when data is not an object', async () => {
      const dto = plainToInstance(SaveAttributeDto, { data: 'string' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data is empty object', async () => {
      const dto = plainToInstance(SaveAttributeDto, { data: {} });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data violates IsSafeObject (too many keys)', async () => {
      const data: Record<string, number> = {};
      for (let i = 0; i < 201; i++) data[`k${i}`] = i;
      const dto = plainToInstance(SaveAttributeDto, { data });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data exceeds 7KB', async () => {
      const dto = plainToInstance(SaveAttributeDto, { data: { big: 'a'.repeat(8 * 1024) } });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });
  });

  // =========================================================
  // GetAttributeDto (inherits GetTelemetryDto transform)
  // =========================================================
  describe('GetAttributeDto', () => {
    it('should inherit metricName split transform from GetTelemetryDto', () => {
      const dto = plainToInstance(GetAttributeDto, { metricName: 'temp,humidity' });
      expect(dto.metricName).toEqual(['temp', 'humidity']);
    });

    it('should inherit single metricName wrap', () => {
      const dto = plainToInstance(GetAttributeDto, { metricName: 'temp' });
      expect(dto.metricName).toEqual(['temp']);
    });

    it('should inherit array passthrough', () => {
      const dto = plainToInstance(GetAttributeDto, { metricName: ['temp'] });
      expect(dto.metricName).toEqual(['temp']);
    });

    it('should pass validation with optional metricName (undefined)', async () => {
      const dto = plainToInstance(GetAttributeDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when metricName is empty array (ArrayNotEmpty inherited)', async () => {
      const dto = plainToInstance(GetAttributeDto, { metricName: [] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });
  });

  // =========================================================
  // DeleteAttributeDto (inherits DeleteTelemetryDto transform)
  // =========================================================
  describe('DeleteAttributeDto', () => {
    it('should inherit metricName split transform', () => {
      const dto = plainToInstance(DeleteAttributeDto, { metricName: 'a,b,c' });
      expect(dto.metricName).toEqual(['a', 'b', 'c']);
    });

    it('should fail when metricName missing', async () => {
      const dto = plainToInstance(DeleteAttributeDto, {});
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
    });

    it('should fail when metricName is empty array', async () => {
      const dto = plainToInstance(DeleteAttributeDto, { metricName: [] });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'metricName')).toBe(true);
      expect(errors.find((e) => e.property === 'metricName')?.constraints?.arrayNotEmpty).toBe(
        'metricName cannot be empty',
      );
    });

    it('should pass with non-empty metricName', async () => {
      const dto = plainToInstance(DeleteAttributeDto, { metricName: ['temp'] });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // GetSetAttDto
  // =========================================================
  describe('GetSetAttDto', () => {
    it('should pass with valid scope and deviceId', async () => {
      const dto = plainToInstance(GetSetAttDto, {
        deviceId: '123',
        scope: AttributeScopeEnum.SHARED,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid scope', async () => {
      const dto = plainToInstance(GetSetAttDto, {
        deviceId: '123',
        scope: 'INVALID_SCOPE',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'scope')).toBe(true);
    });

    it('should fail when scope missing', async () => {
      const dto = plainToInstance(GetSetAttDto, { deviceId: '123' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'scope')).toBe(true);
    });

    it('should fail when deviceId missing', async () => {
      const dto = plainToInstance(GetSetAttDto, { scope: AttributeScopeEnum.SHARED });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'deviceId')).toBe(true);
    });

    it('should fail when deviceId is not numeric string', async () => {
      const dto = plainToInstance(GetSetAttDto, {
        deviceId: 'abc',
        scope: AttributeScopeEnum.SHARED,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'deviceId')).toBe(true);
    });
  });
});
