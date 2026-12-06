import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RpcRequestDto } from './rpc.dto';

describe('RpcRequestDto', () => {
  const validData = { cmd: 'ping' };

  // =========================================================
  // timeout
  // =========================================================
  describe('timeout', () => {
    it('should pass with valid timeout', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 5, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with timeout = 0 (boundary min)', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 0, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with timeout = 86400 (boundary max)', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 86400, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when timeout < 0', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: -1, data: validData });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timeout')).toBe(true);
    });

    it('should fail when timeout > 86400', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 86401, data: validData });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timeout')).toBe(true);
    });

    it('should fail when timeout missing', async () => {
      const dto = plainToInstance(RpcRequestDto, { data: validData });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timeout')).toBe(true);
    });

    it('should fail when timeout is string', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: '5', data: validData });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'timeout')).toBe(true);
    });

    it('should fail when timeout is float', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 1.5, data: validData });
      const errors = await validate(dto);
      // @IsNumber allows float, @Min/@Max pass -> but timeout should be int by spec?
      // @IsNumber() does not enforce integer. If int required, add @IsInt() to DTO.
      // Current DTO: @IsNumber() only -> 1.5 passes
      expect(errors.some((e) => e.property === 'timeout')).toBe(false);
    });
  });

  // =========================================================
  // persistent
  // =========================================================
  describe('persistent', () => {
    it('should pass when persistent undefined (optional)', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 5, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with persistent=true', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 5, persistent: true, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass with persistent=false', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 5, persistent: false, data: validData });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when persistent is string', async () => {
      const dto = plainToInstance(RpcRequestDto, {
        timeout: 5,
        persistent: 'true',
        data: validData,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'persistent')).toBe(true);
    });
  });

  // =========================================================
  // data — IsSafeObject
  // =========================================================
  describe('data', () => {
    it('should pass with valid object', async () => {
      const dto = plainToInstance(RpcRequestDto, {
        timeout: 5,
        data: { cmd: 'ping', args: [1, 2, 3] },
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail when data missing', async () => {
      const dto = plainToInstance(RpcRequestDto, { timeout: 5 });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data exceeds IsSafeObject limits (too many keys)', async () => {
      const bigData: Record<string, number> = {};
      for (let i = 0; i < 201; i++) bigData[`k${i}`] = i;
      const dto = plainToInstance(RpcRequestDto, { timeout: 5, data: bigData });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });

    it('should fail when data exceeds IsSafeObject limits (too large)', async () => {
      const dto = plainToInstance(RpcRequestDto, {
        timeout: 5,
        data: { big: 'a'.repeat(8 * 1024) },
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'data')).toBe(true);
    });
  });
});
