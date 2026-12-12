import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { IpRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { MetricDataType } from '@/shared/data/common.data';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { AttributeTransportService } from './attribute-transport.service';
import { AttributeData, AttributeScopeEnum } from './constants/attribute.data';
import { GetAttributeDto, SaveAttributeDto } from './dto/attribute.dto';

@Controller(`${ApiV1Prefix}/transport`)
@UseGuards(IpRateLimitGuard)
@ApiExcludeController()
export class AttributeTransportController {
  static readonly rateLimitExtraKey = 'at-t';
  constructor(private readonly attributeTransportService: AttributeTransportService) {}

  @Post(':deviceToken/attributes/:scope')
  @IpRateLimit(RateLimitKey.AttributeTransportSet, AttributeTransportController.rateLimitExtraKey)
  async setAttribute(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
    @Body() body: SaveAttributeDto,
  ): Promise<{ success: boolean }> {
    await this.attributeTransportService.setAttribute(deviceToken, scope, body, req.ip);
    return { success: true };
  }

  @Get(':deviceToken/attributes/:scope')
  @IpRateLimit(RateLimitKey.AttributeTransportGet, AttributeTransportController.rateLimitExtraKey)
  async getAttribute(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
    @Query() query: GetAttributeDto,
  ): Promise<{ success: boolean; data: AttributeData }> {
    const res = await this.attributeTransportService.getAttribute(deviceToken, scope, query.metricName || [], req.ip);
    return {
      success: true,
      data: res,
    };
  }

  @Get(':deviceToken/attributes/:scope/:metricName/value')
  @IpRateLimit(RateLimitKey.AttributeTransportGetValue, AttributeTransportController.rateLimitExtraKey)
  async getTelemetryValue(
    @Param('deviceToken', NotEmptyPipe) deviceToken: string,
    @Param('metricName', NotEmptyPipe) metricName: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
    @Req() req: Request,
  ): Promise<MetricDataType> {
    return await this.attributeTransportService.getAttributeValue(deviceToken, scope, metricName, req.ip);
  }
}
