import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WebsocketClient, WsSubscribePayload, wsUnsubscribePayload } from '../constants/websocket.data';
import { WebsocketService } from '../websocket.service';

export abstract class BaseWebsocketGateway implements OnModuleInit, OnModuleDestroy {
  constructor(protected readonly websocketService: WebsocketService) {}
  abstract readonly channel: string;
  onModuleInit() {
    this.websocketService.addCanSubscribe(this.channel, (c: WebsocketClient, p: WsSubscribePayload) =>
      this.canSubscribe(c, p),
    );
    this.websocketService.addOnUnsubscribe(this.channel, (c: WebsocketClient, p: wsUnsubscribePayload) =>
      this.onUnsubscribe(c, p),
    );
  }

  protected readonly publish = (topic: string, message: string): void => {
    this.websocketService.broadcast(this.channel, topic, message);
  };

  onModuleDestroy() {
    this.websocketService.removeCanSubscribe(this.channel);
    this.websocketService.removeOnUnsubscribe(this.channel);
  }

  abstract canSubscribe(client: WebsocketClient, payload: WsSubscribePayload): boolean | Promise<boolean>;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onUnsubscribe(client: WebsocketClient, payload: wsUnsubscribePayload): void | Promise<void> {}
}
