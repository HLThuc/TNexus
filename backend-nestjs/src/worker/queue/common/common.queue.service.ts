import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { CommonJobData } from '../constants/queue.data';

@Injectable()
export class CommonQueueService implements OnModuleInit, OnModuleDestroy {
  private commonQueue!: Queue;

  onModuleInit() {
    this.commonQueue = new Queue(QueueNameEnum.COMMON, {
      connection: bullMqRedisClient,
    });
  }

  async onModuleDestroy() {
    await this.commonQueue?.close();
  }

  async addJob(jobData: CommonJobData) {
    const { data, name, callback, opts } = jobData;
    if (callback && !(await callback(this.commonQueue))) return;
    return await this.commonQueue.add(name, data, opts);
  }
}
