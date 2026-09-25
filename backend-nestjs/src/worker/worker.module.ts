import { AppDataSource } from '@/database/data-source';
import { RedisModule } from '@/redis/redis.module';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryCronService } from './tasks/telemetry-cron.service';

@Module({
  imports: [
    RedisModule,
    TypeOrmModule.forRoot({ ...AppDataSource.options, autoLoadEntities: true }),
    TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric]),
    ConfigModule.forRoot({
      isGlobal: true,
    }),
  ],
  providers: [TelemetryCronService],
})
export class WorkerModule {}
