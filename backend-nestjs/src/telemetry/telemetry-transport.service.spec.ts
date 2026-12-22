// src/telemetry/telemetry-transport.service.spec.ts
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
import { SaveTelemetryType, TelemetryLatestData } from './constants/telemetry.data';
import { TelemetryTransportController } from './telemetry-transport.controller';
import { TelemetryTransportService } from './telemetry-transport.service';
import { TelemetryService } from './telemetry.service';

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

describe('TelemetryTransportService', () => {
  let service: TelemetryTransportService;
  let module: TestingModule;

  let deviceService: { getDeviceCacheByToken: jest.Mock };
  let rateLimitService: { isAllowed: jest.Mock; raiseValue: jest.Mock };
  let telemetryService: { saveData: jest.Mock; getLatestTelemetryData: jest.Mock };

  const mockDevice: DeviceData = {
    id: 'dev-1',
    userId: '2',
    name: 'device 1',
    token: 'token-1',
    status: DeviceStatusEnum.OFFLINE,
  };

  const deviceToken = 'token-1';
  const ip = '192.168.101.24';

  const savePayload: SaveTelemetryType = {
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
    telemetryService = {
      saveData: jest.fn().mockResolvedValue(undefined),
      getLatestTelemetryData: jest.fn().mockResolvedValue({}),
    };

    module = await Test.createTestingModule({
      providers: [
        TelemetryTransportService,
        { provide: DeviceService, useValue: deviceService },
        { provide: RateLimitService, useValue: rateLimitService },
        { provide: TelemetryService, useValue: telemetryService },
      ],
    }).compile();

    service = module.get<TelemetryTransportService>(TelemetryTransportService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  // =========================================================
  // setTelemetry
  // =========================================================
  describe('setTelemetry', () => {
    it('should save telemetry and enforce device rate limit', async () => {
      const expected = appConfig.rateLimit.entries[RateLimitKey.TelemetrySave]?.device;

      await service.setTelemetry(deviceToken, savePayload, ip);

      expect(deviceService.getDeviceCacheByToken).toHaveBeenCalledWith(deviceToken);
      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_TELEMETRY),
        expected?.limit ?? defaultDeviceLimit,
        expected?.windowSec ?? defaultDeviceWindow,
      );
      expect(telemetryService.saveData).toHaveBeenCalledWith(mockDevice.id, savePayload);
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.setTelemetry(deviceToken, savePayload, ip)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
        message: ExceptionMessages.TOO_MANY_REQUESTS,
      });
      expect(telemetryService.saveData).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportSet]?.ip;

      await expect(service.setTelemetry(deviceToken, savePayload, ip)).rejects.toBeInstanceOf(NotFoundException);
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
      expect(rateLimitService.isAllowed).not.toHaveBeenCalled();
      expect(telemetryService.saveData).not.toHaveBeenCalled();
    });

    it('should rethrow non-NotFound errors from device lookup', async () => {
      const err = new Error('db down');
      deviceService.getDeviceCacheByToken.mockRejectedValue(err);

      await expect(service.setTelemetry(deviceToken, savePayload, ip)).rejects.toBe(err);
      expect(rateLimitService.raiseValue).not.toHaveBeenCalled();
    });

    it('should log error and skip IP punishment when ip is missing on NotFound', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());

      await expect(service.setTelemetry(deviceToken, savePayload)).rejects.toBeInstanceOf(NotFoundException);
      expect(loggerSpy).toHaveBeenCalledWith('cannot get ip');
      expect(rateLimitService.raiseValue).not.toHaveBeenCalled();
      loggerSpy.mockRestore();
    });

    it('should fallback to default device limit when config entry missing', async () => {
      const original = appConfig.rateLimit.entries[RateLimitKey.TelemetrySave];
      delete appConfig.rateLimit.entries[RateLimitKey.TelemetrySave];

      await service.setTelemetry(deviceToken, savePayload, ip);

      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.SET_TELEMETRY),
        defaultDeviceLimit,
        defaultDeviceWindow,
      );

      appConfig.rateLimit.entries[RateLimitKey.TelemetrySave] = original;
    });
  });

  // =========================================================
  // getTelemetry
  // =========================================================
  describe('getTelemetry', () => {
    const metricNames = ['temp', 'humidity'];

    it('should return latest telemetry and enforce device rate limit', async () => {
      const expected = appConfig.rateLimit.entries[RateLimitKey.TelemetryLatest]?.device;
      const data = { temp: { value: 25 }, humidity: { value: 60 } } as unknown as TelemetryLatestData;
      telemetryService.getLatestTelemetryData.mockResolvedValue(data);

      const result = await service.getTelemetry(deviceToken, metricNames, ip);

      expect(result).toBe(data);
      expect(rateLimitService.isAllowed).toHaveBeenCalledWith(
        RateLimitKeyUtil.byDevice(mockDevice.id, RateLimitExtraKey.GET_TELEMETRY),
        expected?.limit ?? defaultDeviceLimit,
        expected?.windowSec ?? defaultDeviceWindow,
      );
      expect(telemetryService.getLatestTelemetryData).toHaveBeenCalledWith(mockDevice.id, metricNames);
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.getTelemetry(deviceToken, metricNames, ip)).rejects.toBeInstanceOf(HttpException);
      expect(telemetryService.getLatestTelemetryData).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportGet]?.ip;

      await expect(service.getTelemetry(deviceToken, metricNames, ip)).rejects.toBeInstanceOf(NotFoundException);
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
    });
  });

  // =========================================================
  // getTelemetryValue
  // =========================================================
  describe('getTelemetryValue', () => {
    const metricName = 'temp';

    it('should return single metric value', async () => {
      const value: MetricDataType = { value: 25, timestamp: 123 } as MetricDataType;
      telemetryService.getLatestTelemetryData.mockResolvedValue({ temp: { value } });

      const result = await service.getTelemetryValue(deviceToken, metricName, ip);

      expect(result).toBe(value);
      expect(telemetryService.getLatestTelemetryData).toHaveBeenCalledWith(mockDevice.id, [metricName]);
    });

    it('should throw NotFound when metric missing in result', async () => {
      telemetryService.getLatestTelemetryData.mockResolvedValue({});

      await expect(service.getTelemetryValue(deviceToken, metricName, ip)).rejects.toMatchObject({
        message: ExceptionMessages.METRIC_NAME_NOT_FOUND,
      });
    });

    it('should throw 429 when device rate limit exceeded', async () => {
      rateLimitService.isAllowed.mockResolvedValue(false);

      await expect(service.getTelemetryValue(deviceToken, metricName, ip)).rejects.toBeInstanceOf(HttpException);
      expect(telemetryService.getLatestTelemetryData).not.toHaveBeenCalled();
    });

    it('should punish IP and throw NotFound when device token not found', async () => {
      deviceService.getDeviceCacheByToken.mockRejectedValue(new NotFoundException());
      const ipConfig = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportGetValue]?.ip;

      await expect(service.getTelemetryValue(deviceToken, metricName, ip)).rejects.toBeInstanceOf(NotFoundException);
      expect(rateLimitService.raiseValue).toHaveBeenCalledWith(
        RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
        ipConfig?.limit,
        ipConfig?.windowSec,
        20,
      );
    });
  });
});
