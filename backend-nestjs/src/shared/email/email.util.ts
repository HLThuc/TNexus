import { EmailQueue } from '@/shared/email/constants/email.data';
import { SendEmailEvent } from '@/shared/email/events/send-email.event';
import { InternalServerErrorException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ExceptionMessages } from '../data/common.constant';

export function sendEmail(eventEmitter: EventEmitter2, email: EmailQueue) {
  eventEmitter.emit(SendEmailEvent.EVENT, new SendEmailEvent(email));
}

export function renderEmailTemplate(templateStr: string, context: Record<string, any>): string {
  if (!templateStr) return '';
  return templateStr.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (typeof key !== 'string') {
      throw new InternalServerErrorException(ExceptionMessages.EMAIL_TEMPLATE_KEY_MUST_BE_STRING);
    }
    return context[key] !== undefined ? String(context[key]) : `{{${key}}}`;
  });
}
