import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { OrderByEnum } from '@/shared/data/common.enum';
import { CurrentUserDto } from '@/users/dto/user.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { TelemetryHistorySingleData } from './dto/telemetry.dto';
import {
  DeleteTelemetryDto,
  GetTelemetryDto,
  GetTelemetryHistoryDto,
  saveTelemetryDto,
  TelemetryHistoryData,
} from './dto/telemetry.dto';
import { TelemetryService } from './telemetry.service';

@ApiTags('4. telemetry')
@Controller('telemetry')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Post()
  @ApiOperation({
    summary: 'Insert new telemetry data',
    description:
      'Saves new telemetry data for a specific device associated with the authenticated user.',
  })
  async saveData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: saveTelemetryDto,
  ): Promise<{ success: boolean }> {
    await this.telemetryService.saveData(body, currentUser);
    return { success: true };
  }

  @Get(':deviceId/history')
  @ApiOperation({
    summary: 'Get latest telemetry data',
    description:
      'Retrieves the most recent telemetry data for the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Telemetry metricName(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature', 'humidity'],
  })
  @ApiQuery({
    name: 'startTs',
    required: true,
    type: Number,
    description: 'start timestamp (e.g. 1788245077000).',
  })
  @ApiQuery({
    name: 'endTs',
    required: true,
    type: Number,
    description: 'end timestamp (e.g. 1788245090000).',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'data limit (e.g. 500).',
  })
  @ApiQuery({
    name: 'orderBy',
    required: false,
    type: String,
    enum: OrderByEnum,
    description: 'order (e.g. ASC, DEC).',
  })
  async getData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetTelemetryHistoryDto,
    @Param('deviceId') deviceId: string,
  ): Promise<{
    success: boolean;
    data: Record<string, TelemetryHistorySingleData[]>;
  }> {
    const res = await this.telemetryService.getTelemetryHistory(
      currentUser,
      query,
      deviceId,
    );
    return {
      success: true,
      data: res,
    };
  }

  @Get(':deviceId/latest')
  @ApiOperation({
    summary: 'Get latest telemetry data',
    description:
      'Retrieves the most recent telemetry data for the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Telemetry metricName(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature', 'humidity'],
  })
  async getlatestData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetTelemetryDto,
    @Param('deviceId') deviceId: string,
  ): Promise<{ success: boolean; data: TelemetryHistoryData }> {
    const res = await this.telemetryService.getLatestTelemetryData(
      currentUser,
      deviceId,
      query.metricName || [],
    );
    return {
      success: true,
      data: res,
    };
  }

  @Delete(':deviceId')
  @ApiOperation({
    summary: 'Delete telemetry data',
    description:
      'Deletes telemetry data for a specific device and key associated with the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: true,
    type: [String],
    description:
      "Telemetry metricName(s) to delete (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature'],
  })
  async deleteTelemetryData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: DeleteTelemetryDto,
    @Param('deviceId') deviceId: string,
  ): Promise<{ success: boolean }> {
    const res = await this.telemetryService.deleteTelemetryData(
      currentUser,
      deviceId,
      query.metricName,
    );
    return { success: res };
  }
}
