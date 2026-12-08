import { EmailQueue } from '@/shared/email/constants/email.data';
import { SendEmailEvent } from '@/shared/email/events/send-email.event';
import { EventEmitter2 } from '@nestjs/event-emitter';

export function sendEmail(eventEmitter: EventEmitter2, email: EmailQueue) {
  eventEmitter.emit(SendEmailEvent.EVENT, new SendEmailEvent(email));
}
