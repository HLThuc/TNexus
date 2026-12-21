import { RedisService } from '@/redis/redis.service';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class EmailService implements OnModuleInit {
  private logger = new Logger(EmailService.name);
  private resend!: Resend;
  private emailFrom!: string;
  private enable = false;
  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  onModuleInit() {
    this.resend = new Resend(this.configService.get<string>('RESEND_API_KEY'));
    this.emailFrom = this.configService.get<string>('EMAIL_FROM_TEXT') || '';
    const enable = this.configService.get<string>('ENABLE_SEND_EMAIL', 'false');
    this.enable = (enable ?? 'false').toLowerCase() === 'true';
  }

  async sendEmail(to: string, subject: string, html: string): Promise<boolean> {
    if (!this.enable) {
      const data = { subject, html };
      await this.redisService.redisClient.hsetex(
        RedisKey.emailSend(to),
        'EX',
        5,
        'FIELDS',
        2,
        ...Object.entries(data).flat(),
      );
      return true;
    }
    const res = await this.resend.emails.send({
      from: this.emailFrom,
      to: [to],
      subject: subject,
      html: html,
    });
    if (res.data && !res.error) return true;
    this.logger.error(`send email failed with error: ${JSON.stringify(res.error)}`);
    return false;
  }
}
