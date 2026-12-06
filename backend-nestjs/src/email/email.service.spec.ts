import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { EmailService } from './email.service';

describe('EmailService', () => {
  let service: EmailService;
  const mockResendSend = jest.fn();
  const mockResend = { emails: { send: mockResendSend } };

  jest.mock('resend', () => ({
    Resend: jest.fn().mockImplementation(() => mockResend),
  }));

  beforeEach(async () => {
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
      ],
    }).compile();
    service = module.get(EmailService);
  });

  describe('renderTemplate', () => {
    it('should return empty string when template is empty', () => {
      expect(service.renderTemplate('', {})).toBe('');
    });

    it('should return template unchanged when no placeholder', () => {
      expect(service.renderTemplate('hello world', {})).toBe('hello world');
    });

    it('should replace placeholder with context value', () => {
      expect(service.renderTemplate('hello {{name}}', { name: 'Alice' })).toBe('hello Alice');
    });

    it('should stringify non-string context values', () => {
      expect(service.renderTemplate('count: {{n}}', { n: 42 })).toBe('count: 42');
    });

    it('should keep placeholder when context key missing', () => {
      expect(service.renderTemplate('hello {{name}}', {})).toBe('hello {{name}}');
    });

    it('should replace all occurrences', () => {
      expect(service.renderTemplate('{{a}} {{a}}', { a: 'x' })).toBe('x x');
    });

    it('should not match keys with non-word chars', () => {
      expect(service.renderTemplate('{{a-b}}', { 'a-b': 'x' })).toBe('{{a-b}}');
    });
  });
});
