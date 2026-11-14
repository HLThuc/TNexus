import { DeviceService } from '@/devices/device.service';
import { DeviceDataDto } from '@/devices/dto/device.dto';
import {
  IpRateLimit,
  RateLimitExtraKey,
  RateLimitThreshold,
  RateLimitWindowsSec,
} from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseEnumPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { AttributeService } from './attribute.service';
import { AttributeData, AttributeScopeEnum } from './constants/attribute.data';
import { GetAttributeDto, SaveAttributeDto } from './dto/attribute.dto';

@Controller(`${ApiV1Prefix}/transport`)
@UseGuards(IpRateLimitGuard)
@ApiExcludeController()
export class AttributeTransportController {
  private logger = new Logger(AttributeTransportController.name);
  static readonly rateLimitExtraKey = 'at-t';
  constructor(
    private readonly deviceService: DeviceService,
    private readonly rateLimitService: RateLimitService,
    private readonly attributeService: AttributeService,
  ) {}

  private async rateLimitAndGetDevice(deviceToken: string, req: Request): Promise<DeviceDataDto> {
    try {
      return await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
      const ip = req.ip;
      if (ip) {
        await this.rateLimitService.raiseValue(`ip:${ip}:${AttributeTransportController.rateLimitExtraKey}`, 50, 2, 20);
      }
      this.logger.error('cannot get ip');
      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }
  }

  @Post(':deviceToken/attributes/:scope')
  @IpRateLimit(50, 2, AttributeTransportController.rateLimitExtraKey)
  async setTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
    @Body() body: SaveAttributeDto,
  ): Promise<{ success: boolean }> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.SET_ATTRIBUTES}`,
      RateLimitThreshold.SET_ATTRIBUTES,
      RateLimitWindowsSec.SET_ATTRIBUTES,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    await this.attributeService.saveAttribute(device.id, scope, body);
    return { success: true };
  }

  @Get(':deviceToken/attributes/:scope')
  @IpRateLimit(50, 2, AttributeTransportController.rateLimitExtraKey)
  async getTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
    @Query() query: GetAttributeDto,
  ): Promise<{ success: boolean; data: AttributeData }> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.GET_ATTRIBUTES}`,
      RateLimitThreshold.GET_ATTRIBUTES,
      RateLimitWindowsSec.GET_ATTRIBUTES,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    const res = await this.attributeService.getAttribute(device.id, query.metricName || [], scope);
    return {
      success: true,
      data: res,
    };
  }

  @Get(':deviceToken/attributes/:scope/:metricName/value')
  @IpRateLimit(50, 2, AttributeTransportController.rateLimitExtraKey)
  async getTelemetryValue(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('metricName', NotEmptyPipe) metricName: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
  ): Promise<MetricDataType> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.GET_ATTRIBUTES}`,
      RateLimitThreshold.GET_ATTRIBUTES,
      RateLimitWindowsSec.GET_ATTRIBUTES,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    const res = await this.attributeService.getAttribute(device.id, [metricName], scope);
    if (metricName in res) return res[metricName].value;
    throw new NotFoundException(ExceptionMessages.METRIC_NAME_NOT_FOUND);
  }
}
