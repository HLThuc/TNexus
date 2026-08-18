import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class EmailService {
    private resend: Resend;
    private emailFrom: string;
    constructor(
        private configService: ConfigService
    ) {
        this.resend = new Resend(configService.get<string>('RESEND_API_KEY'));
        this.emailFrom = configService.get<string>('EMAIL_FROM_TEXT') || '';
    }

    async sendEmail(to: string, subject: string, html: string): Promise<boolean> {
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
