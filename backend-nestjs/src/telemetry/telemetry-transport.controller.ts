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
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { TelemetryLatestData } from './constants/telemetry.data';
import { GetTelemetryDto, SaveTelemetryDto } from './dto/telemetry.dto';
import { TelemetryService } from './telemetry.service';

@Controller(`${ApiV1Prefix}/transport`)
@UseGuards(IpRateLimitGuard)
@ApiExcludeController()
export class TelemetryTransportController {
  private logger = new Logger(TelemetryTransportController.name);
  static readonly rateLimitExtraKey = 'tlm-t';
  constructor(
    private readonly telemetryService: TelemetryService,
    private readonly deviceService: DeviceService,
    private readonly rateLimitService: RateLimitService,
  ) {}

  private async rateLimitAndGetDevice(deviceToken: string, req: Request): Promise<DeviceDataDto> {
    try {
      return await this.deviceService.getDeviceCacheByToken(deviceToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
      const ip = req.ip;
      if (ip) {
        await this.rateLimitService.raiseValue(
          `ip:${ip}:${TelemetryTransportController.rateLimitExtraKey}`,
          300,
          2,
          30,
        );
      }
      this.logger.error('cannot get ip');
      throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_FOUND);
    }
  }

  @Post(':deviceToken/telemetry')
  @IpRateLimit(300, 2, TelemetryTransportController.rateLimitExtraKey)
  async setTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Req() req: Request,
    @Body() body: SaveTelemetryDto,
  ): Promise<{ success: boolean }> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.SET_TELEMETRY}`,
      RateLimitThreshold.SET_TELEMETRY,
      RateLimitWindowsSec.SET_TELEMETRY,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    await this.telemetryService.saveData(device.id, body);
    return { success: true };
  }

  @Get(':deviceToken/telemetry')
  @IpRateLimit(300, 2, TelemetryTransportController.rateLimitExtraKey)
  async getTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Req() req: Request,
    @Query() query: GetTelemetryDto,
  ): Promise<{ success: boolean; data: TelemetryLatestData }> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.GET_TELEMETRY}`,
      RateLimitThreshold.GET_TELEMETRY,
      RateLimitWindowsSec.GET_TELEMETRY,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    const res = await this.telemetryService.getLatestTelemetryData(device.id, query.metricName || []);
    return {
      success: true,
      data: res,
    };
  }

  @Get(':deviceToken/telemetry/:metricName/value')
  @IpRateLimit(300, 2, TelemetryTransportController.rateLimitExtraKey)
  async getTelemetryValue(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('metricName', NotEmptyPipe) metricName: string,
    @Req() req: Request,
  ): Promise<MetricDataType> {
    const device = await this.rateLimitAndGetDevice(deviceToken, req);
    const isAllow = await this.rateLimitService.isAllowed(
      `device:${device.id}:${RateLimitExtraKey.GET_TELEMETRY}`,
      RateLimitThreshold.GET_TELEMETRY,
      RateLimitWindowsSec.GET_TELEMETRY,
    );
    if (!isAllow) throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    const res = await this.telemetryService.getLatestTelemetryData(device.id, [metricName]);
    if (metricName in res) return res[metricName].value;
    throw new NotFoundException(ExceptionMessages.METRIC_NAME_NOT_FOUND);
  }
}
