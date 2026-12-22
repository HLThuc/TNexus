// src/attributes/attribute-transport.service.spec.ts
import { appConfig } from '@/config/config';
import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { HttpException, HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AttributeTransportController } from './attribute-transport.controller';
import { AttributeTransportService } from './attribute-transport.service';
import { AttributeService } from './attribute.service';
import { AttributeScopeEnum, SaveAttributeType } from './constants/attribute.data';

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

describe('AttributeTransportService', () => {
  let service: AttributeTransportService;
  let module: TestingModule;

  let deviceService: { getDeviceCacheByToken: jest.Mock };
  let rateLimitService: { isAllowed: jest.Mock; raiseValue: jest.Mock };
  let attributeService: { saveAttribute: jest.Mock; getAttribute: jest.Mock };

  const mockDevice: DeviceData = {
    id: 'dev-1',
    userId: '2',
    name: 'device 1',
    token: 'token-1',
    status: DeviceStatusEnum.OFFLINE,
  };

  const deviceToken = 'token-1';
  const scope = AttributeScopeEnum.SHARED;
  const ip = '192.168.101.24';

  const savePayload: SaveAttributeType = {
    data: { temp: 25, humidity: 60 },
  };

  const defaultDeviceLimit = appConfig.rateLimit.default.device.limit;
  const defaultDeviceWindow = appConfig.rateLimit.default.device.windowSec;

  beforeEach(async () => {
    deviceService = {
      getDeviceCacheByToken: jest.fn().mockResolvedValue(mockDevice),
    };
    rateLimitService = {
      isAllowed: jest.fn().mockResolvedValue(true),
      raiseValue: jest.fn().mockResolvedValue(undefined),
    };
    attributeService = {
      saveAttribute: jest.fn().mockResolvedValue(undefined),
      getAttribute: jest.fn().mockResolvedValue({}),
    };

    module = await Test.createTestingModule({
      providers: [
        AttributeTransportService,
        { provide: DeviceService, useValue: deviceService },
        { provide: RateLimitService, useValue: rateLimitService },
        { provide: AttributeService, useValue: attributeService },
      ],
    }).compile();

    service = module.get<AttributeTransportService>(AttributeTransportService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  // =========================================================
  // setAttribute
  // =========================================================
  describe('setAttribute', () => {
    it('should save attribute and enforce device rate limit', async () => {
      const expected = appConfig.rateLimit.entries[RateLimitKey.AttributeSet]?.device;

      await service.setAttribute(deviceToken, scope, savePayload, ip);

      expect(deviceService.getDeviceCacheByToken).toHaveBeenCalledWith(deviceToken);
      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_ATTRIBUTES),
        expected?.limit ?? defaultDeviceLimit,
        expected?.windowSec ?? defaultDeviceWindow,
      );
      expect(attributeService.saveAttribute).toHaveBeenCalledWith(mockDevice.id, scope, savePayload);
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.setAttribute(deviceToken, scope, savePayload, ip)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
        message: ExceptionMessages.TOO_MANY_REQUESTS,
      });
      expect(attributeService.saveAttribute).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportSet]?.ip;

      await expect(service.setAttribute(deviceToken, scope, savePayload, ip)).rejects.toBeInstanceOf(NotFoundException);
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
      expect(rateLimitService.isAllowed).not.toHaveBeenCalled();
      expect(attributeService.saveAttribute).not.toHaveBeenCalled();
    });

    it('should rethrow non-NotFound errors from device lookup', async () => {
      const err = new Error('db down');
      deviceService.getDeviceCacheByToken.mockRejectedValue(err);

      await expect(service.setAttribute(deviceToken, scope, savePayload, ip)).rejects.toBe(err);
      expect(rateLimitService.raiseValue).not.toHaveBeenCalled();
    });

    it('should log error and skip IP punishment when ip is missing on NotFound', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());

      await expect(service.setAttribute(deviceToken, scope, savePayload)).rejects.toBeInstanceOf(NotFoundException);
      expect(loggerSpy).toHaveBeenCalledWith('cannot get ip');
      expect(rateLimitService.raiseValue).not.toHaveBeenCalled();
      loggerSpy.mockRestore();
    });

    it('should fallback to default device limit when config entry missing', async () => {
      const original = appConfig.rateLimit.entries[RateLimitKey.AttributeSet];
      delete appConfig.rateLimit.entries[RateLimitKey.AttributeSet];

      await service.setAttribute(deviceToken, scope, savePayload, ip);

      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_ATTRIBUTES),
        defaultDeviceLimit,
        defaultDeviceWindow,
      );

      appConfig.rateLimit.entries[RateLimitKey.AttributeSet] = original;
    });
  });

  // =========================================================
  // getAttribute
  // =========================================================
  describe('getAttribute', () => {
    const metricNames = ['temp', 'humidity'];

    it('should return attributes and enforce device rate limit', async () => {
      const expected = appConfig.rateLimit.entries[RateLimitKey.AttributeGet]?.device;
      const data = { temp: { value: 25 }, humidity: { value: 60 } };
      attributeService.getAttribute.mockResolvedValue(data);

      const result = await service.getAttribute(deviceToken, scope, metricNames, ip);

      expect(result).toBe(data);
      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.GET_ATTRIBUTES),
        expected?.limit ?? defaultDeviceLimit,
        expected?.windowSec ?? defaultDeviceWindow,
      );
      expect(attributeService.getAttribute).toHaveBeenCalledWith(mockDevice.id, metricNames, scope);
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.getAttribute(deviceToken, scope, metricNames, ip)).rejects.toBeInstanceOf(HttpException);
      expect(attributeService.getAttribute).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportGet]?.ip;

      await expect(service.getAttribute(deviceToken, scope, metricNames, ip)).rejects.toBeInstanceOf(NotFoundException);
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
    });
  });

  // =========================================================
  // getAttributeValue
  // =========================================================
  describe('getAttributeValue', () => {
    const metricName = 'temp';

    it('should return single metric value', async () => {
      const value: MetricDataType = { value: 25, timestamp: 123 } as MetricDataType;
      attributeService.getAttribute.mockResolvedValue({ temp: { value } });

      const result = await service.getAttributeValue(deviceToken, scope, metricName, ip);

      expect(result).toBe(value);
      expect(attributeService.getAttribute).toHaveBeenCalledWith(mockDevice.id, [metricName], scope);
    });

    it('should throw NotFound when metric missing in result', async () => {
      attributeService.getAttribute.mockResolvedValue({});

      await expect(service.getAttributeValue(deviceToken, scope, metricName, ip)).rejects.toMatchObject({
        message: ExceptionMessages.METRIC_NAME_NOT_FOUND,
      });
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.getAttributeValue(deviceToken, scope, metricName, ip)).rejects.toBeInstanceOf(HttpException);
      expect(attributeService.getAttribute).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportGetValue]?.ip;

      await expect(service.getAttributeValue(deviceToken, scope, metricName, ip)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
    });
  });
});
