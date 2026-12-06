import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GetDevicePagiDto, UpdateDeviceDto } from './device.dto';

describe('Device DTOs', () => {
  // =========================================================
  // UpdateDeviceDto — PartialType behavior
  // =========================================================
  describe('UpdateDeviceDto', () => {
    it('should pass with empty object (all fields optional via PartialType)', async () => {
      const dto = plainToInstance(UpdateDeviceDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with only name', async () => {
      const dto = plainToInstance(UpdateDeviceDto, { name: 'new name' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with only userId', async () => {
      const dto = plainToInstance(UpdateDeviceDto, { userId: '123' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should still enforce MaxLength when name provided', async () => {
      const dto = plainToInstance(UpdateDeviceDto, { name: 'a'.repeat(151) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('should still enforce Matches when userId provided', async () => {
      const dto = plainToInstance(UpdateDeviceDto, { userId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });

    it('should pass with empty string name (IsNotEmpty only fails on empty)', async () => {
      const dto = plainToInstance(UpdateDeviceDto, { name: '' });
      const errors = await validate(dto);
      // @IsNotEmpty fails for empty string, even though field is optional
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });
  });

  // =========================================================
  // GetDevicePagiDto
  // =========================================================
  describe('GetDevicePagiDto', () => {
    it('should pass with empty object (all optional)', async () => {
      const dto = plainToInstance(GetDevicePagiDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should apply default page=1 and limit=10', () => {
      const dto = plainToInstance(GetDevicePagiDto, {});
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(10);
    });

    it('should convert string page/limit to number', () => {
      const dto = plainToInstance(GetDevicePagiDto, { page: '5', limit: '20' });
      expect(dto.page).toBe(5);
      expect(dto.limit).toBe(20);
    });

    it('should pass with valid values', async () => {
      const dto = plainToInstance(GetDevicePagiDto, {
        userId: '123',
        page: 1,
        limit: 10,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when userId is not numeric', async () => {
      const dto = plainToInstance(GetDevicePagiDto, { userId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'userId')).toBe(true);
    });

    it('should fail when page < 1', async () => {
      const dto = plainToInstance(GetDevicePagiDto, { page: 0 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'page')).toBe(true);
    });

    it('should fail when page > 10000', async () => {
      const dto = plainToInstance(GetDevicePagiDto, { page: 10001 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'page')).toBe(true);
    });

    it('should fail when limit > 200', async () => {
      const dto = plainToInstance(GetDevicePagiDto, { limit: 201 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should fail when page is not integer', async () => {
      const dto = plainToInstance(GetDevicePagiDto, { page: 1.5 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'page')).toBe(true);
    });
  });
});
