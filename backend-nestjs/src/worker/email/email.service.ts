import { ExceptionMessages } from '@/shared/data/common.constant';
import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class EmailService {
  private logger = new Logger(EmailService.name);
  private resend: Resend;
  private emailFrom: string;
  constructor(private readonly configService: ConfigService) {
    this.resend = new Resend(configService.get<string>('RESEND_API_KEY'));
    this.emailFrom = configService.get<string>('EMAIL_FROM_TEXT') || '';
  }

  renderTemplate(templateStr: string, context: Record<string, any>): string {
    if (!templateStr) return '';
    return templateStr.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      if (typeof key !== 'string') {
        throw new InternalServerErrorException(ExceptionMessages.EMAIL_TEMPLATE_KEY_MUST_BE_STRING);
      }
      return context[key] !== undefined ? String(context[key]) : `{{${key}}}`;
    });
  }

  async sendEmail(to: string, subject: string, html: string): Promise<boolean> {
    if (process.env.ENVIRONMENT !== 'production') return true;
    const data = await this.resend.emails.send({
      from: this.emailFrom,
      to: [to],
      subject: subject,
      html: html,
    });
    if (!data.error) return true;
    return false;
  }
}
