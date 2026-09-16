import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { AuthService } from '@/auth/auth.service';
import { DeviceService } from '@/devices/device.service';
import { TelemetryActionData } from '@/shared/data/common.data';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { Logger } from '@nestjs/common';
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
import type { WebsocketClient, WsSubscribePayload, wsUnsubscribePayload } from '../constants/websocket.data';

@WebSocketGateway({ path: '/ws/telemetry' })
export class TelemetryGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly AUTH_TIMEOUT = 5000;
  private logger = new Logger(TelemetryGateway.name);
  private deviceSubscriptions = new Map<string, Set<WebsocketClient>>();

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly authService: AuthService,
    private readonly deviceService: DeviceService,
  ) {
    setInterval(() => this.checkHeartbeat(), 30_000);
  }

  private getClientId(deviceId: string, scope: TelemetryScopeEnum | AttributeScopeEnum): string {
    return `${deviceId}:${scope}`;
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
    this.deviceSubscriptions.forEach((clients, clientId) => {
      if (clients.delete(client) && clients.size === 0) {
        this.deviceSubscriptions.delete(clientId);
      }
    });
    this.logger.debug('Client disconnected & cleaned up from rooms');
  }

  @SubscribeMessage('subscribe')
  async handleSubscribe(client: WebsocketClient, payload: WsSubscribePayload) {
    const { deviceId, jwt, scope } = payload;
    if (!deviceId || !jwt || !scope) return;
    // validate scope
    if (!(scope in TelemetryScopeEnum)) return;

    // validate jwt
    const parsedJwt = await this.authService.verifyJwt(jwt);
    if (!parsedJwt) return;
    const expTime = parsedJwt.exp * 1000 - new Date().getTime();
    if (expTime <= 0) {
      client.close(4001, 'Token Expired');
      return;
    }

    // validate deviceId
    try {
      await this.deviceService.validateDeviceOwnership(deviceId, parsedJwt);
    } catch {
      return;
    }
    const MAX_TIMEOUT_MS = 2147483647; // max 24.8 day (max value of int32_t in C++/nodejs core)
    const safeTimeoutMs = Math.min(expTime, MAX_TIMEOUT_MS);
    if (client.authTimer) {
      clearTimeout(client.authTimer);
      client.authTimer = undefined;
    }
    client.authTimer = setTimeout(() => client.close(4001, 'Token Expired'), safeTimeoutMs);
    const clientId = this.getClientId(deviceId, scope);
    if (!this.deviceSubscriptions.has(clientId)) {
      this.deviceSubscriptions.set(clientId, new Set());
    }
    this.deviceSubscriptions.get(clientId)!.add(client);

    client.send(JSON.stringify({ event: 'subscribed', deviceId }));
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: WebsocketClient, payload: wsUnsubscribePayload) {
    const { deviceId, scope } = payload;
    if (!deviceId || !scope) return;
    const clientId = this.getClientId(deviceId, scope);
    const clients = this.deviceSubscriptions.get(clientId);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) {
        this.deviceSubscriptions.delete(clientId);
      }
    }
    client.send(JSON.stringify({ event: 'unsubscribed', deviceId }));
  }

  broadcast(payload: TelemetryActionData) {
    const { deviceId, action, data, scope, timestamp } = payload;
    const clientId = this.getClientId(deviceId, scope);
    const clients = this.deviceSubscriptions.get(clientId);
    if (!clients || clients.size === 0) return;
    const message = JSON.stringify({
      event: `${scope}:${action}`,
      deviceId,
      data,
      timestamp,
    });
    clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      } else if (client.readyState === WebSocket.CLOSED || client.readyState === WebSocket.CLOSING) {
        clients.delete(client);
      }
    });
    if (clients.size === 0) {
      this.deviceSubscriptions.delete(clientId);
    }
  }
}
