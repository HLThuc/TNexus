import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KeyvCacheableMemory } from 'cacheable';
import { AttributesModule } from './attributes/attribute.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboards/dashboard.module';
import { AppDataSource } from './database/data-source';
import { DeviceModule } from './devices/device.module';
import { EventModule } from './events/event.module';
import { HealthModule } from './health/health.module';
import { MqttModule } from './mqtt/mqtt.module';
import { QueueModule } from './queue/queue.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { RedisModule } from './redis/redis.module';
import { RpcModule } from './rpc/rpc.module';
import { RulesModule } from './rules/rule.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { UserModule } from './users/user.module';

@Module({
  imports: [
    HealthModule,
    UserModule,
    TypeOrmModule.forRoot({
      ...AppDataSource.options,
      autoLoadEntities: true,
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validatePredefined: false,
    }),
    CacheModule.register({
      isGlobal: true,
      stores: [
        new KeyvCacheableMemory({
          ttl: 30_000,
          lruSize: 20_000,
          checkInterval: 60_000,
          useClone: false,
        }),
      ],
    }),
    AuthModule,
    EventEmitterModule.forRoot(),
    RedisModule,
    DeviceModule,
    TelemetryModule,
    ScheduleModule.forRoot(),
    AttributesModule,
    RulesModule,
    QueueModule,
    MqttModule,
    RpcModule,
    EventModule,
    RateLimitModule,
    DashboardModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
