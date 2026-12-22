// src/mqtt/mqtt.service.spec.ts
import { AttributeService } from '@/attributes/attribute.service';
import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { appConfig } from '@/config/config';
import { DeviceService } from '@/devices/device.service';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RpcService } from '@/rpc/rpc.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { MqttScopeEnum } from './constants/mqtt.data';
import { MqttService } from './mqtt.service';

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
const mockIsPlainObject = jest.fn();

jest.mock('@/shared/utils/common.util', () => ({
  isEnumGuard: (...args: unknown[]): unknown => mockIsEnumGuard(...args),
  isPlainObject: (...args: unknown[]): unknown => mockIsPlainObject(...args),
}));

const mockIsUUID = jest.fn();

jest.mock('class-validator', () => {
  const actual: Record<string, unknown> = jest.requireActual('class-validator');
  return {
    ...actual,
    isUUID: (...args: unknown[]): unknown => mockIsUUID(...args),
  };
});

describe('MqttService', () => {
  let service: MqttService;
  let module: TestingModule;

  let configService: { getOrThrow: jest.Mock };
  let deviceService: { getDeviceCacheByToken: jest.Mock; handleStatusResponse: jest.Mock };
  let telemetryService: { saveData: jest.Mock };
  let rpcService: { handleResponse: jest.Mock };
  let rateLimitService: { isAllowed: jest.Mock };
  let attributeService: { saveAttribute: jest.Mock };

  // Mock MqttClient
  let mockClient: {
    on: jest.Mock;
    subscribe: jest.Mock;
    publishAsync: jest.Mock;
  };

  // Handlers registered by onModuleInit
  let onConnectHandler: () => void;
  let onErrorHandler: (err: Error) => void;

  const validToken = '123e4567-e89b-12d3-a456-426614174000';
  const mockDevice = { id: 'dev-1', token: validToken };

  beforeEach(async () => {
    mockClient = {
      on: jest.fn().mockImplementation((event: string, handler: (...args: unknown[]) => void) => {
        if (event === 'connect') onConnectHandler = handler;
        if (event === 'error') onErrorHandler = handler;
        return mockClient;
      }),
      subscribe: jest.fn().mockImplementation((_topic: string, _opts: unknown, cb: (err?: Error) => void) => {
        cb();
      }),
      publishAsync: jest.fn().mockResolvedValue(undefined),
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
      getDeviceCacheByToken: jest.fn().mockResolvedValue(mockDevice),
      handleStatusResponse: jest.fn(),
    };
    telemetryService = { saveData: jest.fn().mockResolvedValue(undefined) };
    rpcService = { handleResponse: jest.fn().mockResolvedValue(undefined) };
    rateLimitService = { isAllowed: jest.fn().mockResolvedValue(true) };
    attributeService = { saveAttribute: jest.fn().mockResolvedValue(undefined) };

    module = await Test.createTestingModule({
      providers: [
        MqttService,
        { provide: ConfigService, useValue: configService },
        { provide: DeviceService, useValue: deviceService },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: RpcService, useValue: rpcService },
        { provide: RateLimitService, useValue: rateLimitService },
        { provide: AttributeService, useValue: attributeService },
      ],
    }).compile();

    service = module.get<MqttService>(MqttService);

    mockIsEnumGuard.mockReset();
    mockIsPlainObject.mockReset();
    mockIsUUID.mockReset();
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

    it('should register connect, error, and message handlers', () => {
      service.onModuleInit();

      expect(mockClient.on).toHaveBeenCalledWith('connect', expect.any(Function));
      expect(mockClient.on).toHaveBeenCalledWith('error', expect.any(Function));
      expect(mockClient.on).toHaveBeenCalledWith('message', expect.any(Function));
    });

    it('should subscribe to all topics on connect', () => {
      service.onModuleInit();
      onConnectHandler();

      const expectedTopics = [
        `$share/telemetry-group/${MqttPrefixUrl}/+/${MqttScopeEnum.telemetry}`,
        `$share/attribute-group/${MqttPrefixUrl}/+/${MqttScopeEnum.attributes}`,
        `${MqttPrefixUrl}/+/${MqttScopeEnum.rpc}/twoway/response/+`,
        `${MqttPrefixUrl}/status/response/+`,
      ];
      expectedTopics.forEach((topic) => {
        expect(mockClient.subscribe).toHaveBeenCalledWith(topic, { qos: 1 }, expect.any(Function));
      });
    });

    it('should log error when subscribe fails', () => {
      mockClient.subscribe.mockImplementation((_topic: string, _opts: unknown, cb: (err?: Error) => void) => {
        cb(new Error('sub fail'));
      });
      service.onModuleInit();

      expect(() => onConnectHandler()).not.toThrow();
    });

    it('should log error handler without throwing', () => {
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

    it('should not throw when client is undefined (onModuleInit not called)', async () => {
      await expect(service.publish('some/topic', 'payload')).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // handleIncomingMessage
  // =========================================================
  describe('handleIncomingMessage', () => {
    const payload = Buffer.from(JSON.stringify({ temp: 25 }));

    it('should return early and log when topic has < 4 parts', async () => {
      await service.handleIncomingMessage('a/b', payload);
      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should handle status response when topic matches status pattern', async () => {
      await service.handleIncomingMessage(`${MqttPrefixUrl}/status/response/req-1`, payload);

      expect(deviceService.handleStatusResponse).toHaveBeenCalledWith('req-1', payload.toString());
      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should reject non-uuid token', async () => {
      mockIsUUID.mockReturnValue(false);

      await service.handleIncomingMessage(`${MqttPrefixUrl}/not-uuid/${MqttScopeEnum.telemetry}`, payload);

      expect(deviceService.getDeviceCacheByToken).not.toHaveBeenCalled();
    });

    it('should return when device not found', async () => {
      mockIsUUID.mockReturnValue(true);
      deviceService.getDeviceCacheByToken.mockResolvedValue(null);

      await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.telemetry}`, payload);

      expect(deviceService.getDeviceCacheByToken).toHaveBeenCalledWith(validToken);
      expect(telemetryService.saveData).not.toHaveBeenCalled();
    });

    it('should reject invalid scope', async () => {
      mockIsUUID.mockReturnValue(true);
      mockIsEnumGuard.mockReturnValue(false);

      await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/invalid-scope`, payload);

      expect(telemetryService.saveData).not.toHaveBeenCalled();
      expect(attributeService.saveAttribute).not.toHaveBeenCalled();
    });

    describe('telemetry scope', () => {
      beforeEach(() => {
        mockIsUUID.mockReturnValue(true);
        mockIsEnumGuard.mockReturnValue(true);
        mockIsPlainObject.mockReturnValue(true);
      });

      it('should save telemetry data when allowed', async () => {
        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.telemetry}`, payload);

        expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
          RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_TELEMETRY),
          appConfig.rateLimit.entries[RateLimitKey.TelemetrySave]?.device?.limit,
          appConfig.rateLimit.entries[RateLimitKey.TelemetrySave]?.device?.windowSec,
        );
        expect(telemetryService.saveData).toHaveBeenCalledWith(mockDevice.id, { data: { temp: 25 } });
      });

      it('should not save telemetry when rate limited', async () => {
        rateLimitService.isAllowed.mockResolvedValue(false);

        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.telemetry}`, payload);

        expect(telemetryService.saveData).not.toHaveBeenCalled();
      });

      it('should ignore when message is not a plain object', async () => {
        mockIsPlainObject.mockReturnValue(false);

        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.telemetry}`, payload);

        expect(telemetryService.saveData).not.toHaveBeenCalled();
      });
    });

    describe('attributes scope', () => {
      beforeEach(() => {
        mockIsUUID.mockReturnValue(true);
        mockIsEnumGuard.mockReturnValue(true);
        mockIsPlainObject.mockReturnValue(true);
      });

      it('should save attribute data when allowed', async () => {
        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}`, payload);

        expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
          RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_ATTRIBUTES),
          appConfig.rateLimit.entries[RateLimitKey.AttributeSet]?.device?.limit,
          appConfig.rateLimit.entries[RateLimitKey.AttributeSet]?.device?.windowSec,
        );
        expect(attributeService.saveAttribute).toHaveBeenCalledWith(mockDevice.id, AttributeScopeEnum.CLIENT, {
          data: { temp: 25 },
        });
      });

      it('should not save attribute when rate limited', async () => {
        rateLimitService.isAllowed.mockResolvedValue(false);

        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}`, payload);

        expect(attributeService.saveAttribute).not.toHaveBeenCalled();
      });

      it('should ignore when message is not a plain object', async () => {
        mockIsPlainObject.mockReturnValue(false);

        await service.handleIncomingMessage(`${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.attributes}`, payload);

        expect(attributeService.saveAttribute).not.toHaveBeenCalled();
      });
    });

    describe('rpc scope', () => {
      beforeEach(() => {
        mockIsUUID.mockReturnValue(true);
        mockIsEnumGuard.mockReturnValue(true);
      });

      it('should call rpcService.handleResponse when topic has 7 parts', async () => {
        const rpcTopic = `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response/rpc-id-123`;

        await service.handleIncomingMessage(rpcTopic, payload);

        expect(rpcService.handleResponse).toHaveBeenCalledWith('rpc-id-123', payload.toString());
      });

      it('should ignore rpc topic with wrong part count', async () => {
        const rpcTopic = `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.rpc}/twoway/response`;

        await service.handleIncomingMessage(rpcTopic, payload);

        expect(rpcService.handleResponse).not.toHaveBeenCalled();
      });
    });

    it('should catch and log errors from JSON.parse', async () => {
      mockIsUUID.mockReturnValue(true);
      mockIsEnumGuard.mockReturnValue(true);

      await expect(
        service.handleIncomingMessage(
          `${MqttPrefixUrl}/${validToken}/${MqttScopeEnum.telemetry}`,
          Buffer.from('not-json'),
        ),
      ).resolves.toBeUndefined();

      expect(telemetryService.saveData).not.toHaveBeenCalled();
    });
  });
});
