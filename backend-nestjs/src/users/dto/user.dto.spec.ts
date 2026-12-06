// src/users/dto/user.dto.spec.ts
import { UserRoleEnum } from '@/users/constants/user.data';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChangePasswordDto, GetUserDto } from './user.dto';

describe('User DTOs', () => {
  // =========================================================
  // ChangePasswordDto
  // =========================================================
  describe('ChangePasswordDto', () => {
    const valid = {
      oldPassword: 'OldPass@123',
      newPassword: 'NewPass@456',
    };

    it('should pass with valid passwords', async () => {
      const dto = plainToInstance(ChangePasswordDto, valid);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when oldPassword missing', async () => {
      const dto = plainToInstance(ChangePasswordDto, { newPassword: valid.newPassword });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'oldPassword')).toBe(true);
    });

    it('should fail when newPassword missing', async () => {
      const dto = plainToInstance(ChangePasswordDto, { oldPassword: valid.oldPassword });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when newPassword too short (< 8)', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        newPassword: 'Ab@1',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when newPassword lacks uppercase', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        newPassword: 'newpass@123',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when newPassword lacks number', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        newPassword: 'NewPass@abc',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when newPassword lacks symbol', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        newPassword: 'NewPass1234',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when newPassword exceeds 150 chars', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        newPassword: `Aa1@${'a'.repeat(150)}`,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'newPassword')).toBe(true);
    });

    it('should fail when oldPassword exceeds 150 chars', async () => {
      const dto = plainToInstance(ChangePasswordDto, {
        ...valid,
        oldPassword: 'a'.repeat(151),
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'oldPassword')).toBe(true);
    });
  });

  // =========================================================
  // GetUserDto
  // =========================================================
  describe('GetUserDto', () => {
    it('should pass with empty object (all optional)', async () => {
      const dto = plainToInstance(GetUserDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with keyword only', async () => {
      const dto = plainToInstance(GetUserDto, { keyword: 'foo' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with role only', async () => {
      const dto = plainToInstance(GetUserDto, { role: UserRoleEnum.USER });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid role', async () => {
      const dto = plainToInstance(GetUserDto, { role: 'INVALID' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'role')).toBe(true);
    });

    it('should fail when keyword exceeds 150 chars', async () => {
      const dto = plainToInstance(GetUserDto, { keyword: 'a'.repeat(151) });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'keyword')).toBe(true);
    });

    it('should inherit pagination transforms from PaginationQueryDto', () => {
      const dto = plainToInstance(GetUserDto, { page: '2', limit: '20' });
      // If PaginationQueryDto has @Type(() => Number), these will be numbers
      expect(typeof dto.page).toBe('number');
      expect(typeof dto.limit).toBe('number');
    });
  });
});
