import { Attribute } from '@/attributes/entities/attribute.entity';
import { AppDataSource } from '@/database/data-source';
import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { Device } from '@/devices/entities/device.entity';
import { RedisModule } from '@/redis/redis.module';
import { Rule } from '@/rules/entities/rule.entity';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { User } from '@/users/entities/user.entity';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CleanDatabaseCron } from './tasks/clean-database.cron';
import { FlushTelemetryCron } from './tasks/flush-telemetry.cron';

@Module({
  imports: [
    RedisModule,
    TypeOrmModule.forRoot({ ...AppDataSource.options, autoLoadEntities: true }),
    TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric, User, Device, Attribute, Rule, DeviceEvent]),
    ConfigModule.forRoot({
      isGlobal: true,
      validatePredefined: false,
    }),
  ],
  providers: [FlushTelemetryCron, CleanDatabaseCron],
})
export class WorkerModule {}
