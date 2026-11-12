import { EventUtil } from '@/shared/utils/event.util';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { EventData } from '../constants/event.data';
import { EventService } from '../event.service';

@Injectable()
export class EventListener {
  constructor(private readonly eventService: EventService) {}

  @OnEvent(EventUtil.EVENT)
  async onEvent(event: EventData, userId: string) {
    await this.eventService.pushEvent(event, userId);
  }
}
