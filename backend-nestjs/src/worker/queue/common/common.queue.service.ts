import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { CommonJobName } from '@/shared/utils/common-job.util';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';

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

  async addJob(
    name: CommonJobName,
    data: unknown,
    opts?: JobsOptions,
    callback?: (queue: Queue) => boolean | Promise<boolean>,
  ) {
    if (callback && !(await callback(this.commonQueue))) return;
    return await this.commonQueue.add(name, data, opts);
  }
}
