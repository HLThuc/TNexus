import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { EMAIL_TEMPLATE_PATH_MAP, EmailQueue } from '@/shared/email/constants/email.data';
import { renderEmailTemplate } from '@/shared/email/email.util';
import { EmailService } from '@/worker/email/email.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import { readFile } from 'fs/promises';
import { QueueNameEnum } from '../../../queue/constants/rule-queue.data';

@Injectable()
export class EmailQueueWorker implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(EmailQueueWorker.name);
  private emailWorker!: Worker;
  constructor(private readonly emailService: EmailService) {}

  onModuleInit() {
    this.emailWorker = new Worker(
      QueueNameEnum.EMAIL,
      async (job: Job<EmailQueue>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handleEmailJob(job);
      },
      {
        connection: bullMqRedisClient,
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
      throw new Error(ExceptionMessages.TEMPLATE_PATH_NOT_FOUND.replace('{templateType}', String(data.templateType)));
    }
    let html = await readFile(templatePath, { encoding: 'utf-8' });
    html = renderEmailTemplate(html, data.templateContext);
    const subject = data.subject;
    const to = data.to;
    await this.emailService.sendEmail(to, subject, html);
  }
}
