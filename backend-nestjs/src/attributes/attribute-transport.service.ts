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
import { AttributeTransportController } from './attribute-transport.controller';
import { AttributeService } from './attribute.service';
import { AttributeData, AttributeScopeEnum, SaveAttributeType } from './constants/attribute.data';

/**
 * Service for handling attribute transport operations between devices and the backend.
 * This service manages setting, getting attributes and individual attribute values
 * with rate limiting and device validation.
 */
@Injectable()
export class AttributeTransportService {
  private readonly logger = new Logger(AttributeTransportController.name);

  constructor(
    private readonly deviceService: DeviceService,
    private readonly rateLimitService: RateLimitService,
    private readonly attributeService: AttributeService,
  ) {}

  /**
   * Sets attributes for a specific device
   * @param deviceToken The token identifying the device
   * @param scope The scope of the attributes to set
   * @param data The attribute data to save
   * @param ip Optional IP address for rate limiting fallback
   */
  async setAttribute(
    deviceToken: string,
    scope: AttributeScopeEnum,
    data: SaveAttributeType,
    ip?: string,
  ): Promise<void> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportSet]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for attribute setting
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeSet]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.SET_ATTRIBUTES),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Save the attributes
    await this.attributeService.saveAttribute(device.id, scope, data);
  }

  /**
   * Gets multiple attributes for a specific device
   * @param deviceToken The token identifying the device
   * @param scope The scope of the attributes to get
   * @param metricNames Array of metric names to retrieve
   * @param ip Optional IP address for rate limiting fallback
   * @returns AttributeData containing requested attributes
   */
  async getAttribute(
    deviceToken: string,
    scope: AttributeScopeEnum,
    metricNames: string[],
    ip?: string,
  ): Promise<AttributeData> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportGet]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for attribute getting
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeGet]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.GET_ATTRIBUTES),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Return the requested attributes
    return await this.attributeService.getAttribute(device.id, metricNames, scope);
  }

  /**
   * Gets a specific attribute value for a device
   * @param deviceToken The token identifying the device
   * @param scope The scope of the attribute to get
   * @param metricName The name of the metric to retrieve
   * @param ip Optional IP address for rate limiting fallback
   * @returns MetricDataType containing the requested attribute value
   */
  async getAttributeValue(
    deviceToken: string,
    scope: AttributeScopeEnum,
    metricName: string,
    ip?: string,
  ): Promise<MetricDataType> {
    let rateLimit = appConfig.rateLimit.default.device.limit;
    let windowSec = appConfig.rateLimit.default.device.windowSec;
    let device: DeviceData | undefined;

    try {
      device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;

      // Handle case when device is not found - punish rate limiting for IP
      if (ip) {
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeTransportGetValue]?.ip;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        await this.rateLimitService.raiseValue(
          RateLimitKeyUtil.byIp(ip, AttributeTransportController.rateLimitExtraKey),
          rateLimit,
          windowSec,
          20,
        );
      } else {
        this.logger.error('cannot get ip');
      }

      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }

    // Apply configured rate limiting for attribute getting
    const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeGet]?.device;
    if (configRateLimit) {
      rateLimit = configRateLimit.limit;
      windowSec = configRateLimit.windowSec;
    }

    // Check if request is allowed based on rate limits
    const isAllow = await this.rateLimitService.isAllowed(
      RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.GET_ATTRIBUTES),
      rateLimit,
      windowSec,
    );

    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Get the attribute data and return specific value
    const res = await this.attributeService.getAttribute(device.id, [metricName], scope);
    if (metricName in res) return res[metricName].value;

    throw new NotFoundException(ExceptionMessages.METRIC_NAME_NOT_FOUND);
  }
}
