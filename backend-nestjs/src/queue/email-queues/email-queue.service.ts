import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { EmailQueue } from '@/shared/email/constants/email.data';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import { QueueNameEnum } from '../constants/rule-queue.data';

/**
 * Service for managing email sending jobs in a Redis queue
 * Uses BullMQ for reliable job processing with retry mechanisms
 */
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

  /**
   * Add an email job to the queue for processing
   * @param jobData - The email data to be sent
   * @returns Promise<void> - Resolves when job is added to queue
   */
  async addToQueue(jobData: EmailQueue): Promise<void> {
    const jobOptions: JobsOptions = {
      attempts: 5, // max retry attempts for failed jobs
      backoff: {
        type: 'exponential', // Gradually increase waiting time between retries (5s, 10s, 20s...)
        delay: 5000, // base delay in milliseconds before first retry
      },
      removeOnComplete: true, // Automatically remove job from queue when completed successfully
      removeOnFail: { count: 100 }, // Keep failed jobs for debugging (max 100)
    };

    await this.emailQueue.add('send email', jobData, jobOptions);
  }
}
