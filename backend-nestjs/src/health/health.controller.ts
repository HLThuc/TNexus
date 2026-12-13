import { RedisService } from '@/redis/redis.service';
import { BadRequestException, Controller, Get, HttpCode, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Controller('internal/health')
@ApiExcludeController()
export class HealthCheck {
  private readonly logger = new Logger(HealthCheck.name);
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
  ) {}
  @Get('live')
  @HttpCode(200)
  checkAlive() {
    return { status: 'ok' };
  }

  @Get('ready')
  @HttpCode(200)
  async checkReady() {
    const checks: Record<string, 'up' | 'down'> = {
      database: 'down',
      worker: 'down',
    };

    try {
      if (!this.dataSource.isInitialized) {
        await this.dataSource.initialize();
      }
      await this.dataSource.query('SELECT 1');
      checks.database = 'up';
    } catch {
      this.logger.error(`1. health check fail with checks: ${JSON.stringify(checks)}`);
      throw new ServiceUnavailableException({
        status: 'error',
        checks,
      });
    }

    try {
      const pong = await this.redisService.redisClient.ping();
      if (pong !== 'PONG') {
        throw new Error('Redis PING did not return PONG');
      }
      checks.redis = 'up';
    } catch {
      this.logger.error(`2. health check fail with checks: ${JSON.stringify(checks)}`);
      throw new ServiceUnavailableException({
        status: 'error',
        checks,
      });
    }

    try {
      const response = await fetch('http://worker:3000/internal/health/live', {
        method: 'GET',
        signal: AbortSignal.timeout(2000),
      });

      if (!response.ok) {
        throw new BadRequestException('worker not responding');
      }
      checks.worker = 'up';
    } catch {
      this.logger.error(`3. health check fail with checks: ${JSON.stringify(checks)}`);
      throw new ServiceUnavailableException({
        status: 'error',
        checks,
      });
    }

    return {
      status: 'ok',
      checks,
    };
  }
}
