import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { DeviceIdDto } from '@/shared/dto/common.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SaveTelemetryDto } from './dto/telemetry.dto';
import { TelemetryService } from './telemetry.service';

@Controller(`internal/telemetry`)
@ApiExcludeController()
export class TelemetryInternalController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Post('devices/:deviceId')
  async saveData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: SaveTelemetryDto,
    @Param() param: DeviceIdDto,
  ): Promise<{ success: boolean }> {
    await this.telemetryService.saveData(param.deviceId, body, currentUser);
    return { success: true };
  }
}
