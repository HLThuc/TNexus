import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributesModule } from './attributes/attribute.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboards/dashboard.module';
import { AppDataSource } from './database/data-source';
import { DeviceModule } from './devices/device.module';
import { EmailModule } from './email/email.module';
import { EventModule } from './events/event.module';
import { HealthModule } from './health/health.module';
import { MqttModule } from './mqtt/mqtt.module';
import { QueueModule } from './queue/queue.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { RedisModule } from './redis/redis.module';
import { RpcModule } from './rpc/rpc.module';
import { RulesModule } from './rules/rule.module';
import { RuleQueueSharedModule } from './shared/rule-queue/rule-queue.shared.module';
import { RuleSharedModule } from './shared/rules/rule.shared.module';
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
    AuthModule,
    EmailModule,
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
    RuleSharedModule,
    RuleQueueSharedModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
