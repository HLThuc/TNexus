import { RedisService } from '@/redis/redis.service';
import { renderEmailTemplate } from '@/shared/email/email.util';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { EmailService } from './email.service';

const mockResendSend = jest.fn();
const mockResend = { emails: { send: mockResendSend } };

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => mockResend),
}));

describe('EmailService', () => {
  let service: EmailService;
  let redisHsetex: jest.Mock;
  const originalEnv = process.env.ENVIRONMENT;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockResendSend.mockReset();
    redisHsetex = jest.fn().mockResolvedValue(1);

    const module = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              if (key === 'RESEND_API_KEY') return 'test-key';
              if (key === 'EMAIL_FROM_TEXT') return 'noreply@test.com';
              return undefined;
            }),
          },
        },
        {
          provide: RedisService,
          useValue: { redisClient: { hsetex: redisHsetex } },
        },
      ],
    }).compile();
    service = module.get(EmailService);
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.ENVIRONMENT;
    } else {
      process.env.ENVIRONMENT = originalEnv;
    }
  });

  describe('renderTemplate', () => {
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

  describe('sendEmail', () => {
    describe('test environment (mock via redis)', () => {
      beforeEach(() => {
        process.env.ENVIRONMENT = 'test';
        expect(process.env.ENVIRONMENT).toBe('test');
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

    describe('non-test environment (send via resend)', () => {
      it.each(['production', 'development', 'staging', undefined])(
        'should call resend when ENVIRONMENT is %p',
        async (envValue) => {
          if (envValue === undefined) {
            delete process.env.ENVIRONMENT;
          } else {
            process.env.ENVIRONMENT = envValue;
          }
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
        },
      );

      it('should return false when resend returns error', async () => {
        process.env.ENVIRONMENT = 'production';
        mockResendSend.mockResolvedValue({ data: null, error: { message: 'fail' } });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(false);
      });

      it('should return false when resend returns null data with no error', async () => {
        process.env.ENVIRONMENT = 'production';
        mockResendSend.mockResolvedValue({ data: null, error: null });

        const result = await service.sendEmail('to@test.com', 'subject', '<p>html</p>');

        expect(result).toBe(false);
      });

      it('should return false when resend returns data with error object present', async () => {
        process.env.ENVIRONMENT = 'production';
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
