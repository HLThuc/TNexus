import { CommonJobEvent } from '@/worker/queue/events/common-queue.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CommonQueueService } from '../common/common.queue.service';

@Injectable()
export class CommonJobListener {
  constructor(private readonly commonQueueService: CommonQueueService) {}

  @OnEvent(CommonJobEvent.EVENT)
  async ruleCreatedEvent(event: CommonJobEvent): Promise<void> {
    await this.commonQueueService.addJob(event.data);
  }
}
