import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EventFilterEnum } from '../constants/event.data';
import { GetEventDto, UptoIdDto } from './event.dto';

describe('Event DTOs', () => {
  // =========================================================
  // GetEventDto
  // =========================================================
  describe('GetEventDto', () => {
    it('should pass with empty object (all optional)', async () => {
      const dto = plainToInstance(GetEventDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should convert string limit to number', () => {
      const dto = plainToInstance(GetEventDto, { limit: '10' });
      expect(dto.limit).toBe(10);
    });

    it('should pass with valid filter and pagination', async () => {
      const dto = plainToInstance(GetEventDto, {
        filter: EventFilterEnum.IS_READ,
        limit: 20,
        lastId: '123',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid filter enum', async () => {
      const dto = plainToInstance(GetEventDto, { filter: 'INVALID' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'filter')).toBe(true);
    });

    it('should fail when limit < 1', async () => {
      const dto = plainToInstance(GetEventDto, { limit: 0 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should fail when limit > 30', async () => {
      const dto = plainToInstance(GetEventDto, { limit: 31 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should fail when lastId is not numeric string', async () => {
      const dto = plainToInstance(GetEventDto, { lastId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'lastId')).toBe(true);
    });

    it('should fail when lastId exceeds 19 chars', async () => {
      const dto = plainToInstance(GetEventDto, { lastId: '1'.repeat(20) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'lastId')).toBe(true);
    });

    it('should pass when lastId is exactly 19 numeric chars', async () => {
      const dto = plainToInstance(GetEventDto, { lastId: '1'.repeat(19) });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // =========================================================
  // UptoIdDto
  // =========================================================
  describe('UptoIdDto', () => {
    it('should pass with valid numeric string', async () => {
      const dto = plainToInstance(UptoIdDto, { uptoId: '123' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when uptoId missing', async () => {
      const dto = plainToInstance(UptoIdDto, {});
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'uptoId')).toBe(true);
    });

    it('should fail when uptoId is not numeric', async () => {
      const dto = plainToInstance(UptoIdDto, { uptoId: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'uptoId')).toBe(true);
    });

    it('should fail when uptoId exceeds 19 chars', async () => {
      const dto = plainToInstance(UptoIdDto, { uptoId: '1'.repeat(20) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'uptoId')).toBe(true);
    });

    it('should pass when uptoId is exactly 19 numeric chars', async () => {
      const dto = plainToInstance(UptoIdDto, { uptoId: '1'.repeat(19) });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when uptoId is empty string', async () => {
      const dto = plainToInstance(UptoIdDto, { uptoId: '' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'uptoId')).toBe(true);
    });
  });
});
