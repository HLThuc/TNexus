import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { validateInstance } from '@/shared/utils/common.util';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WebsocketClient, WsChannels, WsSubscribePayload, wsUnsubscribePayload } from '../constants/websocket.data';
import { RedisWebsocketDto } from '../constants/websocket.dto';
import { WebsocketService } from '../websocket.service';

export abstract class BaseWebsocketGateway implements OnModuleInit, OnModuleDestroy {
  protected readonly logger = new Logger('Websocket');
  protected redisClientSub?: RedisSubscription;
  constructor(
    protected readonly websocketService: WebsocketService,
    protected readonly redisService: RedisService,
  ) {}
  abstract readonly channel: WsChannels;
  async onModuleInit() {
    this.websocketService.addCanSubscribe(this.channel, (c: WebsocketClient, p: WsSubscribePayload) =>
      this.canSubscribe(c, p),
    );
    this.websocketService.addOnUnsubscribe(this.channel, (c: WebsocketClient, p: wsUnsubscribePayload) =>
      this.onUnsubscribe(c, p),
    );
    this.redisClientSub = await this.redisService.subscribe(this.channel, (channel: string, message: string) => {
      try {
        if (channel === this.channel) {
          const data = validateInstance(RedisWebsocketDto, JSON.parse(message));
          this.publish(data.topics, data.payload);
        }
      } catch (err) {
        this.logger.error(`error on redis message: ${err}`);
      }
    });
  }

  protected readonly publish = (topics: string[], message: string): void => {
    topics.forEach((topic) => this.websocketService.broadcast(this.channel, topic, message));
  };

  async onModuleDestroy() {
    this.websocketService.removeCanSubscribe(this.channel);
    this.websocketService.removeOnUnsubscribe(this.channel);
    await this.redisClientSub?.unsubscribe();
  }

  abstract canSubscribe(client: WebsocketClient, payload: WsSubscribePayload): boolean | Promise<boolean>;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onUnsubscribe(client: WebsocketClient, payload: wsUnsubscribePayload): void | Promise<void> {}
}
