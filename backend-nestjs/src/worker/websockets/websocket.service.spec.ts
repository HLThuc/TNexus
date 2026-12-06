import { AuthService } from '@/auth/auth.service';
import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Server } from 'ws';
import { WebsocketClient, WsRefreshPayload, WsSubscribePayload } from './constants/websocket.data';
import { WebsocketService } from './websocket.service';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockSetTimeout = jest.fn();
const mockClearTimeout = jest.fn();

jest.mock('timers', () => ({
  setTimeout: (...args: unknown[]): unknown => mockSetTimeout(...args),
  clearTimeout: (...args: unknown[]): unknown => mockClearTimeout(...args),
}));

// ---------------------------------------------------------------
// Typed helpers (method references kept separate to avoid unbound-method)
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

function createClientMock(readyState: number = 1): ClientMockParts {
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

describe('WebsocketService', () => {
  let service: WebsocketService;
  let module: TestingModule;

  let authService: {
    verifyJwt: jest.Mock;
    refresh: jest.Mock;
  };
  let redisService: {
    subscribe: jest.Mock;
    unsubscribe: jest.Mock;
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
    authService = {
      verifyJwt: jest.fn().mockResolvedValue(mockJwtPayload),
      refresh: jest.fn(),
    };
    redisService = {
      subscribe: jest.fn().mockResolvedValue('redis-client-id'),
      unsubscribe: jest.fn().mockResolvedValue(undefined),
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
      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('MAX_WEBSOCKET_CLIENT', 500);
      expect(redisService.subscribe).toHaveBeenCalledWith('DELETE-TOPIC', expect.any(Function));
      expect((service as unknown as { redisClientId: string }).redisClientId).toBe('redis-client-id');
    });
  });

  describe('onModuleDestroy', () => {
    it('should unsubscribe from DELETE-TOPIC', async () => {
      await service.onModuleInit();
      await service.onModuleDestroy();

      expect(redisService.unsubscribe).toHaveBeenCalledWith('DELETE-TOPIC', 'redis-client-id');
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
      const { client, close } = createClientMock();
      (service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions = new Map();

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
      (service as unknown as { maxClientNumber: number }).maxClientNumber = 500;
      const { client } = createClientMock();
      client.authTimer = 'timer-id' as unknown as NodeJS.Timeout;
      (service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions = new Map([
        ['chan:topic', new Set([client])],
      ]);

      service.handleDisconnect(client);

      expect(mockClearTimeout).toHaveBeenCalledWith('timer-id');
      expect(client.authTimer).toBeUndefined();
      expect((service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions.size).toBe(0);
    });

    it('should keep clientId entry if other clients remain', () => {
      const { client: client1 } = createClientMock();
      const { client: client2 } = createClientMock();
      const map = (service as unknown as { clientSubscriptions: ClientSubscriptionsMap }).clientSubscriptions;
      map.set('chan:topic', new Set([client1, client2]));

      service.handleDisconnect(client1);

      expect(map.has('chan:topic')).toBe(true);
      expect(map.get('chan:topic')?.size).toBe(1);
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

    it('should subscribe client and send subscribed event on success', async () => {
      service.addCanSubscribe('chan', jest.fn().mockReturnValue(true));
      mockSetTimeout.mockReturnValue('timer-id');
      const { client, send } = createClientMock();

      await service.handleSubscribe(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"subscribed"'));
      expect(getClientSubscriptions().has('chan:user-1')).toBe(true);
    });
  });

  // =========================================================
  // handleUnsubscribe
  // =========================================================
  describe('handleUnsubscribe', () => {
    it('should return early when channel or topic missing', async () => {
      const { client } = createClientMock();
      await service.handleUnsubscribe(client, { channel: '', topic: '' });

      // no-op assertion, just ensure no throw
    });

    it('should remove client from subscriptions and call onUnsubscribe', async () => {
      const { client, send } = createClientMock();
      const map = getClientSubscriptions();
      map.set('chan:topic', new Set([client]));

      const onUnsub = jest.fn().mockResolvedValue(undefined);
      service.addOnUnsubscribe('chan', onUnsub);

      await service.handleUnsubscribe(client, { channel: 'chan', topic: 'topic' });

      expect(map.has('chan:topic')).toBe(false);
      expect(onUnsub).toHaveBeenCalled();
      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"unsubscribed"'));
    });

    it('should not throw when client not in subscriptions', async () => {
      const { client, send } = createClientMock();

      await service.handleUnsubscribe(client, { channel: 'chan', topic: 'topic' });

      expect(send).toHaveBeenCalled();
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

    it('should refresh and send refreshed event', async () => {
      authService.refresh.mockResolvedValue({
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
      });
      mockSetTimeout.mockReturnValue('timer-id');
      const { client, send } = createClientMock();
      client.verified = true;
      client.authTimer = 'old-timer' as unknown as NodeJS.Timeout;

      await service.handleRefresh(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"refreshed"'));
    });

    it('should send refresh-failed when not verified', async () => {
      authService.refresh.mockResolvedValue({
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
      });
      const { client, send } = createClientMock();
      client.verified = false;

      await service.handleRefresh(client, payload);

      expect(send).toHaveBeenCalledWith(expect.stringContaining('"event":"refresh-failed"'));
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

    it('should close client when new token expired', async () => {
      authService.refresh.mockResolvedValue({
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
      });
      authService.verifyJwt.mockResolvedValue({ ...mockJwtPayload, exp: 1 });
      const { client, close } = createClientMock();
      client.verified = true;

      await service.handleRefresh(client, payload);

      expect(close).toHaveBeenCalledWith(4001, 'Token Expired');
    });
  });

  // =========================================================
  // broadcast
  // =========================================================
  describe('broadcast', () => {
    it('should send message to all connected clients', () => {
      const { client: client1, send: send1 } = createClientMock();
      const { client: client2, send: send2 } = createClientMock();
      const map = getClientSubscriptions();
      map.set('chan:topic', new Set([client1, client2]));

      service.broadcast('chan', 'topic', 'hello');

      expect(send1).toHaveBeenCalledWith('hello');
      expect(send2).toHaveBeenCalledWith('hello');
    });

    it('should skip clients with closed readyState and remove them', () => {
      const { client: openClient, send: openSend } = createClientMock(1); // OPEN
      const { client: closedClient, send: closedSend } = createClientMock(3); // CLOSED

      const map = getClientSubscriptions();
      map.set('chan:topic', new Set([openClient, closedClient]));

      service.broadcast('chan', 'topic', 'msg');

      expect(openSend).toHaveBeenCalled();
      expect(closedSend).not.toHaveBeenCalled();
      expect(map.get('chan:topic')?.has(closedClient)).toBe(false);
    });

    it('should do nothing when no clients for topic', () => {
      expect(() => service.broadcast('chan', 'topic', 'msg')).not.toThrow();
    });
  });

  // =========================================================
  // removeClientFromTopic
  // =========================================================
  describe('removeClientFromTopic', () => {
    it('should close and remove clients for the topic across channels', () => {
      const { client: client1, close: close1 } = createClientMock();
      const { client: client2, close: close2 } = createClientMock();
      service.addCanSubscribe('chan1', jest.fn());
      service.addCanSubscribe('chan2', jest.fn());

      const map = getClientSubscriptions();
      map.set('chan1:topic-x', new Set([client1]));
      map.set('chan2:topic-x', new Set([client2]));

      service.removeClientFromTopic('topic-x');

      expect(close1).toHaveBeenCalledWith(4001, 'User has been deleted');
      expect(close2).toHaveBeenCalledWith(4001, 'User has been deleted');
      expect(map.size).toBe(0);
    });

    it('should not touch clients for other topics', () => {
      const { client, close } = createClientMock();
      service.addCanSubscribe('chan1', jest.fn());
      const map = getClientSubscriptions();
      map.set('chan1:topic-y', new Set([client]));

      service.removeClientFromTopic('topic-x');

      expect(close).not.toHaveBeenCalled();
    });
  });
});
