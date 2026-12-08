import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { EmailQueue } from '@/shared/email/constants/email.data';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import { QueueNameEnum } from '../constants/rule-queue.data';

@Injectable()
export class EmailQueueService implements OnModuleInit, OnModuleDestroy {
  private emailQueue!: Queue;
  constructor() {}

  onModuleInit() {
    this.emailQueue = new Queue(QueueNameEnum.EMAIL, {
      connection: bullMqRedisClient,
    });
  }

  async onModuleDestroy() {
    await this.emailQueue.close();
  }

  async addToQueue(jobData: EmailQueue): Promise<void> {
    const jobOptions: JobsOptions = {
      attempts: 5, // max retry
      backoff: {
        type: 'exponential', // Gradually increase the waiting time: 5s, 10s, 20s, 40s...
        delay: 5000, // base waiting time
      },
      removeOnComplete: true,
      removeOnFail: { count: 100 }, // keep last 100 failed job
    };
    await this.emailQueue.add('send email', jobData, jobOptions);
  }
}
