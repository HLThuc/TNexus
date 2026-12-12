import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { IpRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { MetricDataType } from '@/shared/data/common.data';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { TelemetryLatestData } from './constants/telemetry.data';
import { GetTelemetryDto, SaveTelemetryDto } from './dto/telemetry.dto';
import { TelemetryTransportService } from './telemetry-transport.service';

@ApiTags('9.1 telemetry transport')
@Controller(`${ApiV1Prefix}/transport`)
@UseGuards(IpRateLimitGuard)
@ApiExcludeController(process.env.ENVIRONMENT !== 'development')
export class TelemetryTransportController {
  static readonly rateLimitExtraKey = 'tlm-t';
  constructor(private readonly telemetryTransportService: TelemetryTransportService) {}

  @Post(':deviceToken/telemetry')
  @IpRateLimit(RateLimitKey.TelemetryTransportSet, TelemetryTransportController.rateLimitExtraKey)
  async setTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Req() req: Request,
    @Body() body: SaveTelemetryDto,
  ): Promise<{ success: boolean }> {
    await this.telemetryTransportService.setTelemetry(deviceToken, body, req.ip);
    return { success: true };
  }

  @Get(':deviceToken/telemetry')
  @IpRateLimit(RateLimitKey.TelemetryTransportGet, TelemetryTransportController.rateLimitExtraKey)
  async getTelemetry(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Req() req: Request,
    @Query() query: GetTelemetryDto,
  ): Promise<{ success: boolean; data: TelemetryLatestData }> {
    const res = await this.telemetryTransportService.getTelemetry(deviceToken, query.metricName || [], req.ip);
    return {
      success: true,
      data: res,
    };
  }

  @Get(':deviceToken/telemetry/:metricName/value')
  @IpRateLimit(RateLimitKey.TelemetryTransportGetValue, TelemetryTransportController.rateLimitExtraKey)
  async getTelemetryValue(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('metricName', NotEmptyPipe) metricName: string,
    @Req() req: Request,
  ): Promise<MetricDataType> {
    return await this.telemetryTransportService.getTelemetryValue(deviceToken, metricName, req.ip);
  }
}
