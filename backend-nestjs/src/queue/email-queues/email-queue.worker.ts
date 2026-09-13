import { EMAIL_TEMPLATE_PATH_MAP, EmailQueue } from '@/email/constants/email.data';
import { EmailService } from '@/email/email.service';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import { readFile } from 'fs/promises';
import { QueueNameEnum } from '../constants/rule-queue.data';

@Injectable()
export class EmailQueueWorker implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(EmailQueueWorker.name);
  private emailWorker!: Worker;
  constructor(
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
  ) {}

  onModuleInit() {
    this.emailWorker = new Worker(
      QueueNameEnum.EMAIL,
      async (job: Job<EmailQueue>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handleEmailJob(job);
      },
      {
        connection: getBullMQConfig(this.configService),
        limiter: {
          max: 10, // max 10 email
          duration: 1000, // in 1000ms
        },
        concurrency: 5,
      },
    );
    this.emailWorker.on('failed', (job, err) => {
      this.logger.error(`Email Job ${job?.id} failed:`, err.message);
    });
    this.emailWorker.on('completed', (job) => {
      this.logger.log(`Email Job ${job.id} completed successfully.`);
    });
  }

  async onModuleDestroy() {
    await this.emailWorker.close();
  }

  async handleEmailJob(job: Job<EmailQueue>): Promise<void> {
    const data = job.data;
    const templatePath = EMAIL_TEMPLATE_PATH_MAP[data.templateType];
    if (!templatePath) {
      throw new Error(`Template path not found for type: ${data.templateType}`);
    }
    let html = await readFile(templatePath, { encoding: 'utf-8' });
    html = this.emailService.renderTemplate(html, data.templateContext);
    const subject = data.subject;
    const to = data.to;
    await this.emailService.sendEmail(to, subject, html);
  }
}
