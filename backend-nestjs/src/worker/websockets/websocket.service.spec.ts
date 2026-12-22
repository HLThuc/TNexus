import { AuthService } from '@/auth/auth.service';
import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Server, WebSocket } from 'ws';
import {
  WebsocketClient,
  WsRefreshPayload,
  WsSubscribePayload,
  wsUnsubscribePayload,
} from './constants/websocket.data';
import { WebsocketService } from './websocket.service';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockSetTimeout = jest.fn();
const mockClearTimeout = jest.fn();

jest.mock('timers', () => ({
  setInterval: jest.fn(),
  setTimeout: (...args: unknown[]): unknown => mockSetTimeout(...args),
  clearTimeout: (...args: unknown[]): unknown => mockClearTimeout(...args),
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type OnHandler = (...args: unknown[]) => void;

type ClientMockParts = {
  client: WebsocketClient;
  send: jest.Mock<void, [string]>;
  close: jest.Mock<void, [number?, string?]>;
  ping: jest.Mock<void, []>;
  terminate: jest.Mock<void, []>;
  on: jest.Mock<void, [string, OnHandler]>;
};

function createClientMock(readyState: number = WebSocket.OPEN): ClientMockParts {
  const send = jest.fn<void, [string]>();
  const close = jest.fn<void, [number?, string?]>();
  const ping = jest.fn<void, []>();
  const terminate = jest.fn<void, []>();
  const on = jest.fn<void, [string, OnHandler]>();

  const client = {
    send,
    close,
    ping,
    terminate,
    on,
    readyState,
    isAlive: true,
    verified: false,
    authTimer: undefined,
  } as unknown as WebsocketClient;

  return { client, send, close, ping, terminate, on };
}

type ClientSubscriptionsMap = Map<string, Set<WebsocketClient>>;

function createRedisSubscriptionMock(): RedisSubscription {
  return {
    unsubscribe: jest.fn().mockResolvedValue(undefined),
  } as unknown as RedisSubscription;
}

describe('WebsocketService', () => {
  let service: WebsocketService;
  let module: TestingModule;

  let authService: {
    verifyJwt: jest.Mock;
    refresh: jest.Mock;
  };
  let redisService: {
    subscribe: jest.Mock<Promise<RedisSubscription>, [string, (channel: string, message: string) => void]>;
  };
  let configService: { get: jest.Mock };

  const mockJwtPayload = {
    id: 'user-1',
    email: 'u@test.com',
    role: UserRoleEnum.USER,
    status: UserStatusEnum.ACTIVE,
    exp: Math.floor(Date.now() / 1000) + 3600,
  } as JwtPayload;

  function getClientSubscriptions(): ClientSubscriptionsMap {
    return (service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions;
  }

  beforeEach(async () => {
    jest.spyOn(global, 'setInterval').mockReturnValue(0 as unknown as NodeJS.Timeout);

    authService = {
      verifyJwt: jest.fn().mockResolvedValue(mockJwtPayload),
      refresh: jest.fn(),
    };
    redisService = {
      subscribe: jest.fn<Promise<RedisSubscription>, [string, (channel: string, message: string) => void]>(),
    };
    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'MAX_WEBSOCKET_CLIENT') return defaultValue ?? 500;
        return defaultValue;
      }),
    };

    module = await Test.createTestingModule({
      providers: [
        WebsocketService,
        { provide: AuthService, useValue: authService },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<WebsocketService>(WebsocketService);
    service.server = { clients: new Set() } as unknown as Server;
    // Reset state tạo bởi constructor / test trước
    (service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions = new Map();
    (service as unknown as { canSubscribeMap: Map<string, unknown> }).canSubscribeMap = new Map();
    (service as unknown as { onUnsubscribeMap: Map<string, unknown> }).onUnsubscribeMap = new Map();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should load maxClientNumber and subscribe to DELETE-TOPIC', async () => {
      const sub = createRedisSubscriptionMock();
      redisService.subscribe.mockResolvedValueOnce(sub);

      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('MAX_WEBSOCKET_CLIENT', 500);
      expect(redisService.subscribe).toHaveBeenCalledWith('DELETE-TOPIC', expect.any(Function));
      expect((service as unknown as { redisClientSub: RedisSubscription }).redisClientSub).toBe(sub);
    });

    it('should call removeClientFromTopic when DELETE-TOPIC fires', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribe.mock.calls[0][1];
      const spy = jest.spyOn(service, 'removeClientFromTopic').mockImplementation(() => undefined);

      cb('DELETE-TOPIC', 'user-x');

      expect(spy).toHaveBeenCalledWith('user-x');
    });

    it('should ignore messages from other channels', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribe.mock.calls[0][1];
      const spy = jest.spyOn(service, 'removeClientFromTopic').mockImplementation(() => undefined);

      cb('OTHER', 'user-x');

      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('onModuleDestroy', () => {
    it('should call unsubscribe on the stored RedisSubscription', async () => {
      const sub = createRedisSubscriptionMock();
      redisService.subscribe.mockResolvedValueOnce(sub);
      await service.onModuleInit();

      await service.onModuleDestroy();

      expect(sub.unsubscribe).toHaveBeenCalled();
    });

    it('should not throw when redisClientSub is undefined', async () => {
      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // addCanSubscribe / removeCanSubscribe
  // =========================================================
  describe('addCanSubscribe', () => {
    it('should add callback', () => {
      const cb = jest.fn();
      service.addCanSubscribe('chan', cb);

      expect((service as unknown as { canSubscribeMap: Map<string, unknown> }).canSubscribeMap.get('chan')).toBe(cb);
    });

    it('should throw when channel already exists', () => {
      service.addCanSubscribe('chan', jest.fn());

      expect(() => service.addCanSubscribe('chan', jest.fn())).toThrow(InternalServerErrorException);
      expect(() => service.addCanSubscribe('chan', jest.fn())).toThrow(ExceptionMessages.DUPLICATE_WS_SUBSCRIPTION);
    });
  });

  describe('removeCanSubscribe', () => {
    it('should remove callback', () => {
      service.addCanSubscribe('chan', jest.fn());
      service.removeCanSubscribe('chan');

      expect((service as unknown as { canSubscribeMap: Map<string, unknown> }).canSubscribeMap.has('chan')).toBe(false);
    });

    it('should throw when channel not found', () => {
      expect(() => service.removeCanSubscribe('missing')).toThrow(InternalServerErrorException);
      expect(() => service.removeCanSubscribe('missing')).toThrow(ExceptionMessages.WS_CHANNEL_NOT_FOUND);
    });
  });

  // =========================================================
  // addOnUnsubscribe / removeOnUnsubscribe
  // =========================================================
  describe('addOnUnsubscribe', () => {
    it('should add callback', () => {
      const cb = jest.fn();
      service.addOnUnsubscribe('chan', cb);

      expect((service as unknown as { onUnsubscribeMap: Map<string, unknown> }).onUnsubscribeMap.get('chan')).toBe(cb);
    });

    it('should throw when channel already exists', () => {
      service.addOnUnsubscribe('chan', jest.fn());

      expect(() => service.addOnUnsubscribe('chan', jest.fn())).toThrow(ExceptionMessages.DUPLICATE_WS_UNSUBSCRIPTION);
    });
  });

  describe('removeOnUnsubscribe', () => {
    it('should remove callback', () => {
      service.addOnUnsubscribe('chan', jest.fn());
      service.removeOnUnsubscribe('chan');

      expect((service as unknown as { onUnsubscribeMap: Map<string, unknown> }).onUnsubscribeMap.has('chan')).toBe(
        false,
      );
    });

    it('should throw when channel not found', () => {
      expect(() => service.removeOnUnsubscribe('missing')).toThrow(InternalServerErrorException);
    });
  });

  // =========================================================
  // handleConnection
  // =========================================================
  describe('handleConnection', () => {
    it('should close client when at capacity', () => {
      (service as unknown as { maxClientNumber: number }).maxClientNumber = 0;
      // Đẩy một entry vào clientSubscriptions để size >= maxClientNumber
      getClientSubscriptions().set('chan:topic', new Set([createClientMock().client]));

      const { client, close } = createClientMock();
      service.handleConnection(client, {} as never);

      expect(close).toHaveBeenCalledWith(1013, 'Server at capacity, please try again later');
    });

    it('should set authTimer, isAlive, register pong handler', () => {
      (service as unknown as { maxClientNumber: number }).maxClientNumber = 500;
      mockSetTimeout.mockReturnValue('timer-id');
      const { client, on } = createClientMock();

      service.handleConnection(client, {} as never);

      expect(client.isAlive).toBe(true);
      expect(client.authTimer).toBe('timer-id');
      expect(on).toHaveBeenCalledWith('pong', expect.any(Function));
    });

    it('should reset isAlive to true when pong received', () => {
      (service as unknown as { maxClientNumber: number }).maxClientNumber = 500;
      mockSetTimeout.mockReturnValue('timer-id');
      const { client, on } = createClientMock();
      service.handleConnection(client, {} as never);

      const pongCall = on.mock.calls.find(([e]) => e === 'pong');
      expect(pongCall).toBeDefined();
      const pongHandler = pongCall![1];

      client.isAlive = false;
      pongHandler();
      expect(client.isAlive).toBe(true);
    });
  });

  // =========================================================
  // handleDisconnect
  // =========================================================
  describe('handleDisconnect', () => {
    it('should clear authTimer and remove client from subscriptions', () => {
      const { client } = createClientMock();
      client.authTimer = 'timer-id' as unknown as NodeJS.Timeout;
      getClientSubscriptions().set('chan:topic', new Set([client]));

      service.handleDisconnect(client);

      expect(mockClearTimeout).toHaveBeenCalledWith('timer-id');
      expect(client.authTimer).toBeUndefined();
      expect(getClientSubscriptions().size).toBe(0);
    });

    it('should keep clientId entry if other clients remain', () => {
      const { client: client1 } = createClientMock();
      const { client: client2 } = createClientMock();
      getClientSubscriptions().set('chan:topic', new Set([client1, client2]));

      service.handleDisconnect(client1);

      expect(getClientSubscriptions().has('chan:topic')).toBe(true);
      expect(getClientSubscriptions().get('chan:topic')?.size).toBe(1);
    });
  });

  // =========================================================
  // handleSubscribe
  // =========================================================
  describe('handleSubscribe', () => {
    const payload: WsSubscribePayload = { channel: 'chan', jwt: 'jwt-token' };

    beforeEach(() => {
      (service as unknown as { maxClientNumber: number }).maxClientNumber = 500;
    });

    it('should return early when channel or jwt missing', async () => {
      const { client } = createClientMock();
      await service.handleSubscribe(client, { channel: '', jwt: '' });

      expect(authService.verifyJwt).not.toHaveBeenCalled();
    });

    it('should return when channel not registered', async () => {
      const { client, send } = createClientMock();
      await service.handleSubscribe(client, payload);

      expect(authService.verifyJwt).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    });

    it('should return when jwt invalid', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      authService.verifyJwt.mockResolvedValue(null);

      const { client, send } = createClientMock();
      await service.handleSubscribe(client, payload);

      expect(send).not.toHaveBeenCalled();
    });

    it('should return when canSubscribeCallback returns false', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(false));

      const { client, send } = createClientMock();
      await service.handleSubscribe(client, payload);

      expect(send).not.toHaveBeenCalled();
    });

    it('should close client when token expired', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      authService.verifyJwt.mockResolvedValue({ ...mockJwtPayload, exp: 1 });

      const { client, close } = createClientMock();
      await service.handleSubscribe(client, payload);

      expect(close).toHaveBeenCalledWith(4001, 'Token Expired');
    });

    it('should set authTimer and mark verified on first subscribe', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      mockSetTimeout.mockReturnValue('new-timer');
      const { client } = createClientMock();
      client.verified = false;
      client.authTimer = 'old-timer' as unknown as NodeJS.Timeout;

      await service.handleSubscribe(client, payload);

      expect(mockClearTimeout).toHaveBeenCalledWith('old-timer');
      expect(client.verified).toBe(true);
      expect(client.userId).toBe('user-1');
      expect(client.authTimer).toBe('new-timer');
    });

    it('should NOT re-set authTimer when client is already verified', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      const { client } = createClientMock();
      client.verified = true;
      client.authTimer = 'existing' as unknown as NodeJS.Timeout;

      await service.handleSubscribe(client, payload);

      expect(mockClearTimeout).not.toHaveBeenCalled();
      expect(client.authTimer).toBe('existing');
    });

    it('should subscribe client and send subscribed event on success', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      mockSetTimeout.mockReturnValue('timer-id');
      const { client, send } = createClientMock();

      await service.handleSubscribe(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"subscribed"'));
      expect(getClientSubscriptions().has('chan:user-1')).toBe(true);
      expect(getClientSubscriptions().get('chan:user-1')?.has(client)).toBe(true);
    });

    it('should add to existing subscription set for same clientId', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      mockSetTimeout.mockReturnValue('timer-id');
      const { client: c1 } = createClientMock();
      c1.verified = true;
      c1.userId = 'user-1';
      getClientSubscriptions().set('chan:user-1', new Set([c1]));

      const { client: c2 } = createClientMock();
      c2.verified = true;
      c2.userId = 'user-1';

      await service.handleSubscribe(c2, payload);

      expect(getClientSubscriptions().get('chan:user-1')?.size).toBe(2);
    });
  });

  // =========================================================
  // handleUnsubscribe
  // =========================================================
  describe('handleUnsubscribe', () => {
    it('should send unsubscription-failed when channel missing', async () => {
      const { client, send } = createClientMock();
      client.userId = 'user-1';

      await service.handleUnsubscribe(client, { channel: '', topic: '' } as wsUnsubscribePayload);

      expect(send).toHaveBeenCalledWith(
        JSON.stringify({ event: 'unsubscription-failed', message: 'missing channel field or unverified client' }),
      );
    });

    it('should send unsubscription-failed when client not verified', async () => {
      const { client, send } = createClientMock();
      client.userId = undefined;

      await service.handleUnsubscribe(client, { channel: 'chan' });

      expect(send).toHaveBeenCalledWith(
        JSON.stringify({ event: 'unsubscription-failed', message: 'missing channel field or unverified client' }),
      );
    });

    it('should remove client from subscriptions and call onUnsubscribe', async () => {
      const { client, send } = createClientMock();
      client.userId = 'user-1';
      getClientSubscriptions().set('chan:user-1', new Set([client]));

      const onUnsub = jest.fn().mockResolvedValue(undefined);
      service.addOnUnsubscribe('chan', onUnsub);

      await service.handleUnsubscribe(client, { channel: 'chan' });

      expect(getClientSubscriptions().has('chan:user-1')).toBe(false);
      expect(onUnsub).toHaveBeenCalledWith(client, { channel: 'chan' });
      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"unsubscribed"'));
    });

    it('should not throw when client not in subscriptions', async () => {
      const { client, send } = createClientMock();
      client.userId = 'user-1';

      await service.handleUnsubscribe(client, { channel: 'chan' });

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"unsubscribed"'));
    });

    it('should skip onUnsubscribe callback when not registered', async () => {
      const { client, send } = createClientMock();
      client.userId = 'user-1';

      await expect(service.handleUnsubscribe(client, { channel: 'no-cb' })).resolves.toBeUndefined();

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"unsubscribed"'));
    });
  });

  // =========================================================
  // handleRefresh
  // =========================================================
  describe('handleRefresh', () => {
    const payload: WsRefreshPayload = { refreshJwt: 'refresh-token' };

    it('should return early when refreshJwt missing', async () => {
      const { client } = createClientMock();
      await service.handleRefresh(client, {});

      expect(authService.refresh).not.toHaveBeenCalled();
    });

    it('should refresh and send refreshed event when verified + authTimer', async () => {
      authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      mockSetTimeout.mockReturnValue('new-timer');
      const { client, send } = createClientMock();
      client.verified = true;
      client.authTimer = 'old-timer' as unknown as NodeJS.Timeout;

      await service.handleRefresh(client, payload);

      expect(mockClearTimeout).toHaveBeenCalledWith('old-timer');
      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"refreshed"'));
      expect(send).toHaveBeenCalledWith(expect.stringContaining('new-access'));
    });

    it('should send refresh-failed when not verified', async () => {
      authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      const { client, send } = createClientMock();
      client.verified = false;
      client.authTimer = 'old-timer' as unknown as NodeJS.Timeout;

      await service.handleRefresh(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"refresh-failed"'));
    });

    it('should send refresh-failed when verified but no authTimer', async () => {
      authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      const { client, send } = createClientMock();
      client.verified = true;
      client.authTimer = undefined;

      await service.handleRefresh(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"refresh-failed"'));
    });

    it('should return early when new token verify fails', async () => {
      authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      authService.verifyJwt.mockResolvedValue(null);
      const { client, send } = createClientMock();
      client.verified = true;

      await service.handleRefresh(client, payload);

      expect(send).not.toHaveBeenCalled();
    });

    it('should close client when new token expired', async () => {
      authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      authService.verifyJwt.mockResolvedValue({ ...mockJwtPayload, exp: 1 });
      const { client, close } = createClientMock();
      client.verified = true;

      await service.handleRefresh(client, payload);

      expect(close).toHaveBeenCalledWith(4001, 'Token Expired');
    });

    it('should catch and log error from authService.refresh', async () => {
      authService.refresh.mockRejectedValue(new Error('refresh fail'));
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);
      const { client } = createClientMock();

      await service.handleRefresh(client, payload);

      expect(loggerSpy).toHaveBeenCalled();
    });
  });

  // =========================================================
  // broadcast
  // =========================================================
  describe('broadcast', () => {
    it('should send message to all OPEN clients', () => {
      const { client: client1, send: send1 } = createClientMock(WebSocket.OPEN);
      const { client: client2, send: send2 } = createClientMock(WebSocket.OPEN);
      getClientSubscriptions().set('chan:topic', new Set([client1, client2]));

      service.broadcast('chan', 'topic', 'hello');

      expect(send1).toHaveBeenCalledWith('hello');
      expect(send2).toHaveBeenCalledWith('hello');
    });

    it('should remove CLOSED/CLOSING clients', () => {
      const { client: openClient, send: openSend } = createClientMock(WebSocket.OPEN);
      const { client: closedClient, send: closedSend } = createClientMock(WebSocket.CLOSED);

      getClientSubscriptions().set('chan:topic', new Set([openClient, closedClient]));

      service.broadcast('chan', 'topic', 'msg');

      expect(openSend).toHaveBeenCalled();
      expect(closedSend).not.toHaveBeenCalled();
      expect(getClientSubscriptions().get('chan:topic')?.has(closedClient)).toBe(false);
    });

    it('should delete clientId entry when all clients removed', () => {
      const { client: closedClient } = createClientMock(WebSocket.CLOSED);
      getClientSubscriptions().set('chan:topic', new Set([closedClient]));

      service.broadcast('chan', 'topic', 'msg');

      expect(getClientSubscriptions().has('chan:topic')).toBe(false);
    });

    it('should do nothing when no clients for topic', () => {
      expect(() => service.broadcast('chan', 'topic', 'msg')).not.toThrow();
    });
  });

  // =========================================================
  // removeClientFromTopic
  // =========================================================
  describe('removeClientFromTopic', () => {
    it('should close and remove clients for the topic across registered channels', () => {
      service.addCanSubscribe('chan1', jest.fn());
      service.addCanSubscribe('chan2', jest.fn());

      const { client: client1, close: close1 } = createClientMock();
      const { client: client2, close: close2 } = createClientMock();

      getClientSubscriptions().set('chan1:topic-x', new Set([client1]));
      getClientSubscriptions().set('chan2:topic-x', new Set([client2]));

      service.removeClientFromTopic('topic-x');

      expect(close1).toHaveBeenCalledWith(4001, 'User has been deleted');
      expect(close2).toHaveBeenCalledWith(4001, 'User has been deleted');
      expect(getClientSubscriptions().size).toBe(0);
    });

    it('should not touch clients for other topics', () => {
      service.addCanSubscribe('chan1', jest.fn());
      const { client, close } = createClientMock();
      getClientSubscriptions().set('chan1:topic-y', new Set([client]));

      service.removeClientFromTopic('topic-x');

      expect(close).not.toHaveBeenCalled();
    });

    it('should skip channels with no subscribers for the topic', () => {
      service.addCanSubscribe('chan1', jest.fn());
      // Không set entry nào trong clientSubscriptions

      expect(() => service.removeClientFromTopic('topic-x')).not.toThrow();
      expect(getClientSubscriptions().size).toBe(0);
    });
  });
});
