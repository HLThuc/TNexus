import { appConfig } from '@/config/config';
import { DeviceData } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { SaveTelemetryType, TelemetryLatestData } from './constants/telemetry.data';
import { TelemetryTransportController } from './telemetry-transport.controller';
import { TelemetryService } from './telemetry.service';

/**
 * Service for handling telemetry transport operations between devices and the backend.
 * This service manages setting, getting telemetry data and individual telemetry values
 * with rate limiting and device validation.
 */
@Injectable()
export class TelemetryTransportService {
  private readonly logger = new Logger(TelemetryTransportService.name);

  constructor(
    private readonly deviceService: DeviceService,
    private readonly rateLimitService: RateLimitService,
    private readonly telemetryService: TelemetryService,
  ) {}

  /**
   * Sets telemetry data for a specific device
   * @param deviceToken The token identifying the device
   * @param data The telemetry data to save
   * @param ip Optional IP address for rate limiting fallback
   */
  async setTelemetry(deviceToken: string, data: SaveTelemetryType, ip?: string): Promise<void> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportSet]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for telemetry saving
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetrySave]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.SET_TELEMETRY),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Save the telemetry data
    await this.telemetryService.saveData(device.id, data);
  }

  /**
   * Gets latest telemetry data for a specific device
   * @param deviceToken The token identifying the device
   * @param metricNames Array of metric names to retrieve
   * @param ip Optional IP address for rate limiting fallback
   * @returns TelemetryLatestData containing requested telemetry metrics
   */
  async getTelemetry(deviceToken: string, metricNames: string[], ip?: string): Promise<TelemetryLatestData> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportGet]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for telemetry getting
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetryLatest]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.GET_TELEMETRY),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Return the requested telemetry data
    return await this.telemetryService.getLatestTelemetryData(device.id, metricNames);
  }

  /**
   * Gets a specific telemetry value for a device
   * @param deviceToken The token identifying the device
   * @param metricName The name of the metric to retrieve
   * @param ip Optional IP address for rate limiting fallback
   * @returns MetricDataType containing the requested telemetry value
   */
  async getTelemetryValue(deviceToken: string, metricName: string, ip?: string): Promise<MetricDataType> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetryTransportGetValue]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, TelemetryTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for telemetry getting
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetryLatest]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.GET_TELEMETRY),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Get the telemetry data and return specific value
    const res = await this.telemetryService.getLatestTelemetryData(device.id, [metricName]);
    if (metricName in res) return res[metricName].value;

    throw new NotFoundException(ExceptionMessages.METRIC_NAME_NOT_FOUND);
  }
}
