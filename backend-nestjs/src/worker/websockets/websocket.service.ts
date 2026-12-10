import { AuthService } from '@/auth/auth.service';
import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { IncomingMessage } from 'http';
import { clearTimeout, setTimeout } from 'timers';
import { Server } from 'ws';
import type {
  WebsocketClient,
  WsRefreshPayload,
  WsSubscribePayload,
  wsUnsubscribePayload,
} from './constants/websocket.data';

@WebSocketGateway(3001, { path: '/ws/v1' })
export class WebsocketService implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
  private readonly AUTH_TIMEOUT = 5000;
  private redisClientSub?: RedisSubscription;
  private logger = new Logger(WebsocketService.name);
  private maxClientNumber = 0;
  private canSubscribeMap = new Map<
    string,
    (client: WebsocketClient, payload: WsSubscribePayload) => boolean | Promise<boolean>
  >();
  private onUnsubscribeMap = new Map<
    string,
    (client: WebsocketClient, payload: wsUnsubscribePayload) => void | Promise<void>
  >();
  private clientSubscriptions = new Map<string, Set<WebsocketClient>>();

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly authService: AuthService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {
    setInterval(() => this.checkHeartbeat(), 30_000);
  }

  async onModuleInit() {
    this.maxClientNumber = +this.configService.get<number>('MAX_WEBSOCKET_CLIENT', 500);
    this.redisClientSub = await this.redisService.subscribe('DELETE-TOPIC', (channel: string, message: string) => {
      if (channel === 'DELETE-TOPIC') this.removeClientFromTopic(message);
    });
  }

  async onModuleDestroy() {
    await this.redisClientSub?.unsubscribe();
  }

  addCanSubscribe(
    channel: string,
    callbackfn: (client: WebsocketClient, payload: WsSubscribePayload) => boolean | Promise<boolean>,
  ): void {
    if (this.canSubscribeMap.get(channel)) {
      throw new InternalServerErrorException(ExceptionMessages.DUPLICATE_WS_SUBSCRIPTION);
    }
    this.canSubscribeMap.set(channel, callbackfn);
  }

  removeCanSubscribe(channel: string): void {
    if (!this.canSubscribeMap.get(channel)) {
      throw new InternalServerErrorException(ExceptionMessages.WS_CHANNEL_NOT_FOUND);
    }
    this.canSubscribeMap.delete(channel);
  }

  addOnUnsubscribe(
    channel: string,
    callbackfn: (client: WebsocketClient, payload: wsUnsubscribePayload) => void | Promise<void>,
  ): void {
    if (this.onUnsubscribeMap.get(channel)) {
      throw new InternalServerErrorException(ExceptionMessages.DUPLICATE_WS_UNSUBSCRIPTION);
    }
    this.onUnsubscribeMap.set(channel, callbackfn);
  }

  removeOnUnsubscribe(channel: string): void {
    if (!this.onUnsubscribeMap.get(channel)) {
      throw new InternalServerErrorException(ExceptionMessages.WS_CHANNEL_NOT_FOUND);
    }
    this.onUnsubscribeMap.delete(channel);
  }

  private getClientId(channel: string, topic: string): string {
    return `${channel}:${topic}`;
  }

  private checkHeartbeat(): void {
    this.server.clients.forEach((client: WebsocketClient) => {
      if (client.isAlive === false) {
        client.terminate();
        return;
      }
      client.isAlive = true;
      client.ping();
    });
  }

  handleConnection(client: WebsocketClient, _req: IncomingMessage): void {
    if (this.clientSubscriptions.size >= this.maxClientNumber) {
      client.close(1013, 'Server at capacity, please try again later');
      return;
    }
    client.isAlive = true;
    client.authTimer = setTimeout(() => client.close(4001, 'Handshake Timeout'), this.AUTH_TIMEOUT);
    client.on('pong', () => {
      client.isAlive = true;
    });

    this.logger.debug('Client connected via WS');
  }

  handleDisconnect(client: WebsocketClient): void {
    if (client.authTimer) {
      clearTimeout(client.authTimer);
      client.authTimer = undefined;
    }
    this.clientSubscriptions.forEach((clients, clientId) => {
      if (clients.delete(client) && clients.size === 0) {
        this.clientSubscriptions.delete(clientId);
      }
    });
    this.logger.debug('Client disconnected & cleaned up from rooms');
  }

  @SubscribeMessage('subscribe')
  async handleSubscribe(client: WebsocketClient, payload: WsSubscribePayload): Promise<void> {
    const { channel, jwt } = payload;
    if (!channel || !jwt) return;
    // validate channel
    const canContinueCallback = this.canSubscribeMap.get(channel);
    if (!canContinueCallback) {
      // channel not found
      return;
    }

    // validate jwt
    const parsedJwt = await this.authService.verifyJwt(jwt);
    if (!parsedJwt) return;
    payload.parsedJwt = parsedJwt;

    // validate by observer
    const canContinue = await canContinueCallback(client, payload);
    if (!canContinue) return;
    const topic = parsedJwt.id;
    const expTime = parsedJwt.exp * 1000 - new Date().getTime();
    if (expTime <= 0) {
      client.close(4001, 'Token Expired');
      return;
    }
    if (client.authTimer && !client.verified) {
      const MAX_TIMEOUT_MS = 2147483647; // max 24.8 day (max value of int32_t in C++/nodejs core)
      const safeTimeoutMs = Math.min(expTime, MAX_TIMEOUT_MS);
      clearTimeout(client.authTimer);
      client.authTimer = undefined;
      client.authTimer = setTimeout(() => client.close(4001, 'Token Expired'), safeTimeoutMs);
      client.verified = true;
      client.userId = parsedJwt.id;
    }
    const clientId = this.getClientId(channel, topic);
    if (!this.clientSubscriptions.has(clientId)) {
      this.clientSubscriptions.set(clientId, new Set());
    }
    this.clientSubscriptions.get(clientId)!.add(client);

    client.send(JSON.stringify({ event: 'subscribed', clientId }));
  }

  @SubscribeMessage('unsubscribe')
  async handleUnsubscribe(client: WebsocketClient, payload: wsUnsubscribePayload): Promise<void> {
    const { channel } = payload;
    if (!channel || !client.userId) {
      client.send(
        JSON.stringify({ event: 'unsubscription-failed', message: 'missing channel field or unverified client' }),
      );
      return;
    }
    const clientId = this.getClientId(channel, client.userId);
    const clients = this.clientSubscriptions.get(clientId);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) {
        this.clientSubscriptions.delete(clientId);
      }
    }
    const onUnsubscribe = this.onUnsubscribeMap.get(channel);
    if (onUnsubscribe) {
      await onUnsubscribe(client, payload);
    }
    client.send(JSON.stringify({ event: 'unsubscribed', clientId }));
  }

  @SubscribeMessage('refresh')
  async handleRefresh(client: WebsocketClient, payload: WsRefreshPayload): Promise<void> {
    if (payload.refreshJwt) {
      try {
        const newTokens = await this.authService.refresh(payload.refreshJwt);
        const parsedJwt = await this.authService.verifyJwt(newTokens.accessToken);
        if (!parsedJwt) {
          return;
        }
        const expTime = parsedJwt.exp * 1000 - new Date().getTime();
        if (expTime <= 0) {
          client.close(4001, 'Token Expired');
          return;
        }
        const MAX_TIMEOUT_MS = 2147483647; // max 24.8 day (max value of int32_t in C++/nodejs core)
        const safeTimeoutMs = Math.min(expTime, MAX_TIMEOUT_MS);
        if (client.authTimer && client.verified) {
          clearTimeout(client.authTimer);
          client.authTimer = undefined;
          client.authTimer = setTimeout(() => client.close(4001, 'Token Expired'), safeTimeoutMs);
          client.send(
            JSON.stringify({
              event: 'refreshed',
              ...newTokens,
            }),
          );
        } else {
          client.send(JSON.stringify({ event: 'refresh-failed' }));
        }
      } catch (err) {
        this.logger.error(`refresh failed for client: ${err}`);
      }
    }
  }

  broadcast(channel: string, topic: string, message: string): void {
    const clientId = this.getClientId(channel, topic);
    const clients = this.clientSubscriptions.get(clientId);
    if (!clients || clients.size === 0) return;
    clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      } else if (client.readyState === WebSocket.CLOSED || client.readyState === WebSocket.CLOSING) {
        clients.delete(client);
      }
    });
    if (clients.size === 0) {
      this.clientSubscriptions.delete(clientId);
    }
  }

  removeClientFromTopic(topic: string): void {
    const channels = this.canSubscribeMap.keys();
    for (const channel of channels) {
      const clientId = this.getClientId(channel, topic);
      const clients = this.clientSubscriptions.get(clientId);
      if (clients && clients.size) {
        clients.forEach((client) => {
          client.close(4001, 'User has been deleted');
          clients.delete(client);
        });
        if (clients.size === 0) {
          this.clientSubscriptions.delete(clientId);
        }
      }
    }
  }
}
