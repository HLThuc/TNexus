import { EmailQueue } from '../constants/email.data';

export class SendEmailEvent {
  constructor(public readonly email: EmailQueue) {}

  static readonly EVENT = 'email-event';
}
