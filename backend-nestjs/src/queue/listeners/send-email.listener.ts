import { SendEmailEvent } from '@/shared/email/events/send-email.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EmailQueueService } from '../email-queues/email-queue.service';

@Injectable()
export class SendEmailListener {
  constructor(private readonly emailQueueService: EmailQueueService) {}

  @OnEvent(SendEmailEvent.EVENT)
  async ruleCreatedEvent(event: SendEmailEvent): Promise<void> {
    const email = event.email;
    await this.emailQueueService.addToQueue(email);
  }
}
