import { Controller, Get, HttpCode } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

@Controller('health')
@ApiExcludeController()
export class HealthCheck {
  @Get()
  @HttpCode(200)
  checkHealth() {
    return { status: 'ok' };
  }
}
