import { CommonJobName, CommonJobUtil } from '@/shared/utils/common-job.util';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { JobsOptions, Queue } from 'bullmq';
import { CommonQueueService } from '../common/common.queue.service';

@Injectable()
export class CommonJobListener {
  constructor(private readonly commonQueueService: CommonQueueService) {}

  @OnEvent(CommonJobUtil.event)
  async ruleCreatedEvent(
    name: CommonJobName,
    data: unknown,
    opts?: JobsOptions,
    callback?: (queue: Queue) => boolean | Promise<boolean>,
  ): Promise<void> {
    await this.commonQueueService.addJob(name, data, opts, callback);
  }
}
