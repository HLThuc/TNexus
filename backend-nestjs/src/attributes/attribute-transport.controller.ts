import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { IpRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { MetricDataType } from '@/shared/data/common.data';
import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AttributeTransportService } from './attribute-transport.service';
import { AttributeData, AttributeScopeEnum } from './constants/attribute.data';
import {
  AttributeTransportDto,
  AttributeTransportValueDto,
  GetAttributeDto,
  SaveAttributeDto,
} from './dto/attribute.dto';

@ApiTags('9.0 attributes transport')
@Controller(`${ApiV1Prefix}/transport`)
@UseGuards(IpRateLimitGuard)
@ApiExcludeController(process.env.ENVIRONMENT !== 'development')
export class AttributeTransportController {
  static readonly rateLimitExtraKey = 'at-t';
  constructor(private readonly attributeTransportService: AttributeTransportService) {}

  @ApiParam({
    name: 'deviceToken',
    required: true,
    type: String,
    description: 'Device token (UUID).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
  })
  @Post(':deviceToken/attributes/:scope')
  @IpRateLimit(RateLimitKey.AttributeTransportSet, AttributeTransportController.rateLimitExtraKey)
  async setAttribute(
    @Param() param: AttributeTransportDto,
    @Req() req: Request,
    @Body() body: SaveAttributeDto,
  ): Promise<{ success: boolean }> {
    await this.attributeTransportService.setAttribute(param.deviceToken, param.scope, body, req.ip);
    return { success: true };
  }

  @ApiParam({
    name: 'deviceToken',
    required: true,
    type: String,
    description: 'Device token (UUID).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
  })
  @Get(':deviceToken/attributes/:scope')
  @IpRateLimit(RateLimitKey.AttributeTransportGet, AttributeTransportController.rateLimitExtraKey)
  async getAttribute(
    @Param() param: AttributeTransportDto,
    @Req() req: Request,
    @Query() query: GetAttributeDto,
  ): Promise<{ success: boolean; data: AttributeData }> {
    const res = await this.attributeTransportService.getAttribute(
      param.deviceToken,
      param.scope,
      query.metricName || [],
      req.ip,
    );
    return {
      success: true,
      data: res,
    };
  }

  @ApiParam({
    name: 'deviceToken',
    required: true,
    type: String,
    description: 'Device token (UUID).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
  })
  @ApiParam({
    name: 'metricName',
    required: true,
    type: String,
    description: 'Metric name',
  })
  @Get(':deviceToken/attributes/:scope/:metricName/value')
  @IpRateLimit(RateLimitKey.AttributeTransportGetValue, AttributeTransportController.rateLimitExtraKey)
  async getTelemetryValue(@Param() param: AttributeTransportValueDto, @Req() req: Request): Promise<MetricDataType> {
    return await this.attributeTransportService.getAttributeValue(
      param.deviceToken,
      param.scope,
      param.metricName,
      req.ip,
    );
  }
}
