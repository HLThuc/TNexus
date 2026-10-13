import { UserDeletedEvent } from '@/users/events/user-deleted.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WebsocketService } from '../websocket.service';

@Injectable()
export class RemoveTopicListener {
  constructor(private readonly websocketService: WebsocketService) {}

  @OnEvent(UserDeletedEvent.EVENT)
  onDeviceEvent(event: UserDeletedEvent) {
    this.websocketService.removeClientFromTopic(event.id);
  }
}
