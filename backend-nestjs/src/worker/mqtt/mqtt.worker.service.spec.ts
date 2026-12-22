import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceService } from '@/devices/device.service';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisService } from '@/redis/redis.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { AttributeWorkerService } from '../attributes/attribute.worker.service';
import { RpcWorkerService } from '../rpc/rpc.worker.service';
import { MqttWorkerService } from './mqtt.worker.service';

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
const mockConnect = jest.fn();
jest.mock('mqtt', () => ({
  connect: (...args: unknown[]): unknown => mockConnect(...args),
}));

const mockIsEnumGuard = jest.fn();
const mockValidateInstance = jest.fn();
jest.mock('@/shared/utils/common.util', () => ({
  isEnumGuard: (...args: unknown[]): unknown => mockIsEnumGuard(...args),
  validateInstance: (...args: unknown[]): unknown => mockValidateInstance(...args),
}));

const mockMqttReplyClientAttributes = jest.fn();
const mockMqttReplySharedAttributes = jest.fn();
jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: {
    replyClientAttributes: (...args: unknown[]): unknown => mockMqttReplyClientAttributes(...args),
    replySharedAttributes: (...args: unknown[]): unknown => mockMqttReplySharedAttributes(...args),
  },
}));

const mockIsRpcPersistent = jest.fn();
jest.mock('@/shared/utils/rpc.util', () => ({
  RpcPersistentUtil: {
    isRpcPersistent: (...args: unknown[]): unknown => mockIsRpcPersistent(...args),
  },
}));

const mockIsUUID = jest.fn();
jest.mock('class-validator', () => {
  const actual: Record<string, unknown> = jest.requireActual('class-validator');
  return {
    ...actual,
    isUUID: (...args: unknown[]): unknown => mockIsUUID(...args),
  };
});

describe('MqttWorkerService', () => {
  let service: MqttWorkerService;
  let module: TestingModule;

  let configService: { getOrThrow: jest.Mock };
  let deviceService: { handleStatusResponse: jest.Mock; getDeviceCacheByToken: jest.Mock };
  let rpcWorkerService: { handlePersistentResponse: jest.Mock };
  let rateLimitService: { isAllowed: jest.Mock };
  let attributeWorkerService: { getAttributeDataWithFilter: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let redisService: { redisClient: { publish: jest.Mock } };

  type OnHandler = (...args: unknown[]) => void;
  let mockClient: {
    on: jest.Mock<void, [string, OnHandler]>;
    subscribe: jest.Mock<void, [string, unknown, (err?: Error) => void]>;
    publishAsync: jest.Mock<Promise<void>, [string, string]>;
  };

  let onConnectHandler: OnHandler;
  let onErrorHandler: OnHandler;

  const validToken = '123e4567-e89b-12d3-a456-426614174000';
  const validRpcId = '223e4567-e89b-12d3-a456-426614174000';
  const mockDevice = { id: 'dev-1', token: validToken };

  beforeEach(async () => {
    mockClient = {
      on: jest.fn<void, [string, OnHandler]>().mockImplementation((event: string, handler: OnHandler) => {
        if (event === 'connect') onConnectHandler = handler;
        if (event === 'error') onErrorHandler = handler;
      }),
      subscribe: jest
        .fn<void, [string, unknown, (err?: Error) => void]>()
        .mockImplementation((_topic: string, _opts: unknown, cb: (err?: Error) => void) => cb()),
      publishAsync: jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined),
    };
    mockConnect.mockReturnValue(mockClient);

    configService = {
      getOrThrow: jest.fn().mockImplementation((key: string) => {
        if (key === 'MQTT_BACKEND_USERNAME') return 'user';
        if (key === 'MQTT_BACKEND_PASSWORD') return 'pass';
        return undefined;
      }),
    };
    deviceService = {
      handleStatusResponse: jest.fn(),
      getDeviceCacheByToken: jest.fn().mockResolvedValue(mockDevice),
    };
    rpcWorkerService = { handlePersistentResponse: jest.fn().mockResolvedValue(undefined) };
    rateLimitService = { isAllowed: jest.fn().mockResolvedValue(true) };
    attributeWorkerService = { getAttributeDataWithFilter: jest.fn().mockResolvedValue({ temp: 25 }) };
    eventEmitter = { emit: jest.fn() };
    redisService = { redisClient: { publish: jest.fn() } };

    module = await Test.createTestingModule({
      providers: [
        MqttWorkerService,
        { provide: ConfigService, useValue: configService },
        { provide: DeviceService, useValue: deviceService },
        { provide: RpcWorkerService, useValue: rpcWorkerService },
        { provide: RateLimitService, useValue: rateLimitService },
        { provide: AttributeWorkerService, useValue: attributeWorkerService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: RedisService, useValue: redisService },
      ],
    }).compile();

    service = module.get<MqttWorkerService>(MqttWorkerService);

    mockIsEnumGuard.mockReset();
    mockValidateInstance.mockReset().mockImplementation((_cls: unknown, value: unknown) => value);
    mockIsRpcPersistent.mockReset();
    mockIsUUID.mockReset();
    mockMqttReplyClientAttributes.mockReset();
    mockMqttReplySharedAttributes.mockReset();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit
  // =========================================================
  describe('onModuleInit', () => {
    it('should connect to MQTT with correct options', () => {
      service.onModuleInit();

      expect(mockConnect).toHaveBeenCalledWith('mqtt://mosquitto:1883', {
        clean: true,
        connectTimeout: 4000,
        username: 'user',
        password: 'pass',
        reconnectPeriod: 1000,
      });
    });

    it('should subscribe to 3 topics on connect', () => {
      service.onModuleInit();
      onConnectHandler();

      const expectedTopics = [
        `${MqttPrefixUrl}/status/response/+`,
        `${MqttPrefixUrl}/+/${MqttScopeEnum.rpc}/twoway/response/+`,
        `${MqttPrefixUrl}/+/${MqttScopeEnum.attributes}/+/request/+`,
      ];
      expectedTopics.forEach((topic) => {
        expect(mockClient.subscribe).toHaveBeenCalledWith(topic, { qos: 1 }, expect.any(Function));
      });
    });

    it('should log error when subscribe fails', () => {
      mockClient.subscribe.mockImplementation((_topic: string, _opts: unknown, cb: (err?: Error) => void) =>
        cb(new Error('sub fail')),
      );
      service.onModuleInit();

      expect(() => onConnectHandler()).not.toThrow();
    });

    it('should not throw on error handler', () => {
      service.onModuleInit();
      expect(() => onErrorHandler(new Error('connect error'))).not.toThrow();
    });
  });

  // =========================================================
  // publish
  // =========================================================
  describe('publish', () => {
    it('should call publishAsync on client', async () => {
      service.onModuleInit();

      await service.publish('some/topic', 'payload');

      expect(mockClient.publishAsync).toHaveBeenCalledWith('some/topic', 'payload');
    });

    it('should not throw when client undefined', async () => {
      await expect(service.publish('some/topic', 'payload')).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // handleIncomingMessage
  // =========================================================
  describe('handleIncomingMessage', () => {
    const payload = Buffer.from(JSON.stringify({ keys: ['temp'] }));

    it('should return early when topic has < 4 parts', async () => {
      await service.handleIncomingMessage('a/b', payload);
      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should handle status response', async () => {
      await service.handleIncomingMessage(`${MqttPrefixUrl}/status/response/req-1`, payload);

      expect(deviceService.handleStatusResponse).toHaveBeenCalledWith('req-1', payload.toString());
      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should reject invalid scope', async () => {
      mockIsEnumGuard.mockReturnValue(false);

      await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/invalid/request/id`, payload);

      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should reject non-uuid token', async () => {
      mockIsEnumGuard.mockReturnValue(true);
      mockIsUUID.mockReturnValue(false);

      await service.handleIncomingMessage(`${MqttPrefixUrl}/not-uuid/${MqttScopeEnum.rpc}/x/y/z`, payload);

      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should return when device not found', async () => {
      mockIsEnumGuard.mockReturnValue(true);
      mockIsUUID.mockReturnValue(true);
      deviceService.getDeviceCacheByToken.mockResolvedValue(null);

      await service.handleIncomingMessage(
        `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/x`,
        payload,
      );

      expect(rpcWorkerService.handlePersistentResponse).not.toHaveBeenCalled();
    });

    // -------------------------------------------------------
    // rpc persistent branch
    // -------------------------------------------------------
    describe('rpc persistent', () => {
      beforeEach(() => {
        mockIsEnumGuard.mockReturnValue(true);
        mockIsUUID.mockReturnValue(true);
      });

      it('should handle persistent rpc response', async () => {
        mockIsRpcPersistent.mockResolvedValue(true);
        rateLimitService.isAllowed.mockResolvedValue(true);

        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/${validRpcId}`,
          payload,
        );

        expect(mockIsRpcPersistent).toHaveBeenCalled();
        expect(rpcWorkerService.handlePersistentResponse).toHaveBeenCalledWith(
          mockDevice,
          validRpcId,
          payload.toString(),
        );
      });

      it('should skip when rpcId not uuid', async () => {
        mockIsUUID.mockReturnValueOnce(true).mockReturnValueOnce(false);

        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/not-uuid`,
          payload,
        );

        expect(rpcWorkerService.handlePersistentResponse).not.toHaveBeenCalled();
      });

      it('should skip when not persistent', async () => {
        mockIsRpcPersistent.mockResolvedValue(false);

        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/${validRpcId}`,
          payload,
        );

        expect(rpcWorkerService.handlePersistentResponse).not.toHaveBeenCalled();
      });

      it('should skip when rate limited', async () => {
        mockIsRpcPersistent.mockResolvedValue(true);
        rateLimitService.isAllowed.mockResolvedValue(false);

        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/${validRpcId}`,
          payload,
        );

        expect(rpcWorkerService.handlePersistentResponse).not.toHaveBeenCalled();
      });
    });

    // -------------------------------------------------------
    // attributes request branch
    // -------------------------------------------------------
    describe('attributes request', () => {
      beforeEach(() => {
        mockIsEnumGuard.mockReturnValue(true);
        mockIsUUID.mockReturnValue(true);
      });

      it('should reply client attributes', async () => {
        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}/client/request/req-1`,
          payload,
        );

        expect(attributeWorkerService.getAttributeDataWithFilter).toHaveBeenCalledWith(
          mockDevice.id,
          AttributeScopeEnum.CLIENT,
          ['temp'],
        );
        expect(mockMqttReplyClientAttributes).toHaveBeenCalledWith(eventEmitter, mockDevice.token, 'req-1', {
          temp: 25,
        });
      });

      it('should reply shared attributes', async () => {
        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}/shared/request/req-2`,
          payload,
        );

        expect(attributeWorkerService.getAttributeDataWithFilter).toHaveBeenCalledWith(
          mockDevice.id,
          AttributeScopeEnum.SHARED,
          ['temp'],
        );
        expect(mockMqttReplySharedAttributes).toHaveBeenCalledWith(eventEmitter, mockDevice.token, 'req-2', {
          temp: 25,
        });
      });

      it('should skip when rate limited', async () => {
        rateLimitService.isAllowed.mockResolvedValue(false);

        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}/client/request/req-1`,
          payload,
        );

        expect(attributeWorkerService.getAttributeDataWithFilter).not.toHaveBeenCalled();
      });

      it('should skip reply when attScope is unknown', async () => {
        await service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}/unknown/request/req-1`,
          payload,
        );

        expect(attributeWorkerService.getAttributeDataWithFilter).not.toHaveBeenCalled();
        expect(mockMqttReplyClientAttributes).not.toHaveBeenCalled();
        expect(mockMqttReplySharedAttributes).not.toHaveBeenCalled();
      });
    });

    it('should catch and log errors from JSON.parse', async () => {
      mockIsEnumGuard.mockReturnValue(true);
      mockIsUUID.mockReturnValue(true);

      await expect(
        service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}/client/request/req-1`,
          Buffer.from('not-json'),
        ),
      ).resolves.toBeUndefined();

      expect(attributeWorkerService.getAttributeDataWithFilter).not.toHaveBeenCalled();
    });
  });
});
