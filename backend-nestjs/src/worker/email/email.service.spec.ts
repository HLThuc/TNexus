import { RedisService } from '@/redis/redis.service';
import { renderEmailTemplate } from '@/shared/email/email.util';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { EmailService } from './email.service';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

const mockResendSend = jest.fn();
const mockResend = { emails: { send: mockResendSend } };

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => mockResend),
}));

describe('EmailService', () => {
  let service: EmailService;
  let redisHsetex: jest.Mock;
  let configGet: jest.Mock;

  const createModule = async (enableSendEmail: string | undefined) => {
    configGet = jest.fn().mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 'test-key';
      if (key === 'EMAIL_FROM_TEXT') return 'noreply@test.com';
      if (key === 'ENABLE_SEND_EMAIL') return enableSendEmail;
      return undefined;
    });

    const module = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: { get: configGet },
        },
        {
          provide: RedisService,
          useValue: { redisClient: { hsetex: redisHsetex } },
        },
      ],
    }).compile();

    service = module.get(EmailService);
    service.onModuleInit();
    return service;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockResendSend.mockReset();
    redisHsetex = jest.fn().mockResolvedValue(1);
  });

  describe('renderTemplate', () => {
    beforeEach(async () => {
      await createModule('false');
    });

    it('should return empty string when template is empty', () => {
      expect(renderEmailTemplate('', {})).toBe('');
    });

    it('should return template unchanged when no placeholder', () => {
      expect(renderEmailTemplate('hello world', {})).toBe('hello world');
    });

    it('should replace placeholder with context value', () => {
      expect(renderEmailTemplate('hello {{name}}', { name: 'Alice' })).toBe('hello Alice');
    });

    it('should stringify non-string context values', () => {
      expect(renderEmailTemplate('count: {{n}}', { n: 42 })).toBe('count: 42');
    });

    it('should keep placeholder when context key missing', () => {
      expect(renderEmailTemplate('hello {{name}}', {})).toBe('hello {{name}}');
    });

    it('should replace all occurrences', () => {
      expect(renderEmailTemplate('{{a}} {{a}}', { a: 'x' })).toBe('x x');
    });

    it('should not match keys with non-word chars', () => {
      expect(renderEmailTemplate('{{a-b}}', { 'a-b': 'x' })).toBe('{{a-b}}');
    });
  });

  describe('onModuleInit', () => {
    it('should treat "true" as enabled (case-insensitive)', async () => {
      await createModule('TRUE');
      mockResendSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });

      const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

      expect(result).toBe(true);
      expect(mockResendSend).toHaveBeenCalled();
      expect(redisHsetex).not.toHaveBeenCalled();
    });

    it.each(['false', 'FALSE', 'no', '0', undefined])('should treat %p as disabled', async (value) => {
      await createModule(value);

      const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

      expect(result).toBe(true);
      expect(mockResendSend).not.toHaveBeenCalled();
      expect(redisHsetex).toHaveBeenCalledTimes(1);
    });
  });

  describe('sendEmail', () => {
    describe('when ENABLE_SEND_EMAIL is false (mock via redis)', () => {
      beforeEach(async () => {
        await createModule('false');
      });

      it('should write email data to redis and skip resend', async () => {
        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(true);
        expect(mockResendSend).not.toHaveBeenCalled();
        expect(redisHsetex).toHaveBeenCalledTimes(1);
        expect(redisHsetex).toHaveBeenCalledWith(
          expect.any(String),
          'EX',
          5,
          'FIELDS',
          2,
          'subject',
          'subject',
          'html',
          '<p>html</p>',
        );
      });

      it('should use redis key derived from recipient', async () => {
        await service.sendEmail('user@example.com', 's', 'h');

        expect(redisHsetex).toHaveBeenCalledTimes(1);
        const calledKey = (redisHsetex.mock.calls[0] as unknown[])[0] as string;
        expect(calledKey).toContain('user@example.com');
      });
    });

    describe('when ENABLE_SEND_EMAIL is true (send via resend)', () => {
      beforeEach(async () => {
        await createModule('true');
      });

      it('should call resend with correct payload', async () => {
        mockResendSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(true);
        expect(redisHsetex).not.toHaveBeenCalled();
        expect(mockResendSend).toHaveBeenCalledWith({
          from: 'noreply@test.com',
          to: ['to@test.com'],
          subject: 'subject',
          html: '<p>html</p>',
        });
      });

      it('should return false when resend returns error', async () => {
        mockResendSend.mockResolvedValue({ data: null, error: { message: 'fail' } });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(false);
      });

      it('should return false when resend returns null data with no error', async () => {
        mockResendSend.mockResolvedValue({ data: null, error: null });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(false);
      });

      it('should return false when resend returns data with error object present', async () => {
        mockResendSend.mockResolvedValue({
          data: { id: 'email-1' },
          error: { message: 'partial' },
        });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(false);
      });
    });
  });
});
