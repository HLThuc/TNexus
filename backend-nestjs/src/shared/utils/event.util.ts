import { EventData } from '@/events/constants/event.data';
import { EventEmitter2 } from '@nestjs/event-emitter';

export class EventUtil {
  static EVENT = 'event';

  static pushEvent(eventEmitter: EventEmitter2, event: EventData, userId: string) {
    eventEmitter.emit(EventUtil.EVENT, event, userId);
  }
}
