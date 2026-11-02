import { Event } from '../entities/event.entity';

export class EventEvent {
  constructor(public readonly data: { event: Event; userIds: string[] }) {}

  static readonly EVENT = 'event';
}
