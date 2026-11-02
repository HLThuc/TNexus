import { EventEvent } from '@/events/events/event.event';
import { RedisService } from '@/redis/redis.service';
import { publishWebsocketMessage } from '@/shared/utils/websocket.ultil';
import { RedisWebsocketDto } from '@/worker/websockets/constants/websocket.dto';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class EventListener {
  constructor(private readonly redisService: RedisService) {}

  @OnEvent(EventEvent.EVENT)
  async onEvent(event: EventEvent) {
    const eventData = event.data;
    const wsMessage: RedisWebsocketDto = {
      topics: eventData.userIds,
      payload: JSON.stringify(eventData.event),
    };
    await publishWebsocketMessage(this.redisService, 'EVENT', wsMessage);
  }
}
