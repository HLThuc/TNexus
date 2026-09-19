import { AuthService } from '@/auth/auth.service';
import { InternalServerErrorException, Logger } from '@nestjs/common';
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
import type { WebsocketClient, WsSubscribePayload, wsUnsubscribePayload } from './constants/websocket.data';

@WebSocketGateway({ path: '/ws' })
export class WebsocketService implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly AUTH_TIMEOUT = 5000;
  private logger = new Logger(WebsocketService.name);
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

  constructor(private readonly authService: AuthService) {
    setInterval(() => this.checkHeartbeat(), 30_000);
  }

  addCanSubscribe(
    channel: string,
    callbackfn: (client: WebsocketClient, payload: WsSubscribePayload) => boolean | Promise<boolean>,
  ) {
    if (this.canSubscribeMap.get(channel)) {
      throw new InternalServerErrorException('duplicate websocket channel subscription');
    }
    this.canSubscribeMap.set(channel, callbackfn);
  }

  removeCanSubscribe(channel: string) {
    if (!this.canSubscribeMap.get(channel)) {
      throw new InternalServerErrorException('websocket channel not found');
    }
    this.canSubscribeMap.delete(channel);
  }

  addOnUnsubscribe(
    channel: string,
    callbackfn: (client: WebsocketClient, payload: wsUnsubscribePayload) => void | Promise<void>,
  ) {
    if (this.onUnsubscribeMap.get(channel)) {
      throw new InternalServerErrorException('duplicate websocket channel unsubscription');
    }
    this.onUnsubscribeMap.set(channel, callbackfn);
  }

  removeOnUnsubscribe(channel: string) {
    if (!this.onUnsubscribeMap.get(channel)) {
      throw new InternalServerErrorException('websocket channel not found');
    }
    this.onUnsubscribeMap.delete(channel);
  }

  private getClientId(channel: string, topic: string): string {
    return `${channel}:${topic}`;
  }

  private checkHeartbeat() {
    this.server.clients.forEach((client: WebsocketClient) => {
      if (client.isAlive === false) {
        client.terminate();
        return;
      }
      client.isAlive = true;
      client.ping();
    });
  }

  handleConnection(client: WebsocketClient, _req: IncomingMessage) {
    client.isAlive = true;
    client.authTimer = setTimeout(() => client.close(4001, 'Handshake Timeout'), this.AUTH_TIMEOUT);
    client.on('pong', () => {
      client.isAlive = true;
    });

    this.logger.debug('Client connected via WS');
  }

  handleDisconnect(client: WebsocketClient) {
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
  async handleSubscribe(client: WebsocketClient, payload: WsSubscribePayload) {
    const { channel, jwt, topic } = payload;
    if (!channel || !jwt || !topic) return;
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
    const expTime = parsedJwt.exp * 1000 - new Date().getTime();
    if (expTime <= 0) {
      client.close(4001, 'Token Expired');
      return;
    }
    const MAX_TIMEOUT_MS = 2147483647; // max 24.8 day (max value of int32_t in C++/nodejs core)
    const safeTimeoutMs = Math.min(expTime, MAX_TIMEOUT_MS);
    if (client.authTimer) {
      clearTimeout(client.authTimer);
      client.authTimer = undefined;
    }
    client.authTimer = setTimeout(() => client.close(4001, 'Token Expired'), safeTimeoutMs);
    const clientId = this.getClientId(channel, topic);
    if (!this.clientSubscriptions.has(clientId)) {
      this.clientSubscriptions.set(clientId, new Set());
    }
    this.clientSubscriptions.get(clientId)!.add(client);

    client.send(JSON.stringify({ event: 'subscribed', clientId }));
  }

  @SubscribeMessage('unsubscribe')
  async handleUnsubscribe(client: WebsocketClient, payload: wsUnsubscribePayload) {
    const { channel, topic } = payload;
    if (!channel || !topic) return;
    const clientId = this.getClientId(channel, topic);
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

  broadcast(channel: string, topic: string, message: string) {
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
}
