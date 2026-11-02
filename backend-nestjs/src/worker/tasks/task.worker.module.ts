import { Attribute } from '@/attributes/entities/attribute.entity';
import { Device } from '@/devices/entities/device.entity';
import { Event } from '@/events/entities/event.entity';
import { RedisModule } from '@/redis/redis.module';
import { Rule } from '@/rules/entities/rule.entity';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { User } from '@/users/entities/user.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CleanDatabaseCron } from './clean-database.cron';
import { FlushTelemetryCron } from './flush-telemetry.cron';

@Module({
  imports: [
    TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric, User, Device, Attribute, Rule, Event]),
    RedisModule,
  ],
  providers: [CleanDatabaseCron, FlushTelemetryCron],
})
export class TaskWorkerModule {}
