import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppDataSource } from './data-source';
import { ConfigModule } from '@nestjs/config';
import { UserModule } from './users/user.module';
import { AuthModule } from './auth/auth.module';
import { SeedModule } from './database/seed.module';
import { EmailModule } from './email/email.module';
import { RedisModule } from './redis/redis.module';
import { DeviceModule } from './devices/device.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { ScheduleModule } from '@nestjs/schedule';
import { AttributesModule } from './attributes/attribute.module';
import { RulesModule } from './rules/rule.module';
import { QueueModule } from './queue/queue.module';

@Module({
  imports: [
    UserModule,
    SeedModule,
    TypeOrmModule.forRoot({
      ...AppDataSource.options,
      autoLoadEntities: true,
    }),
    ConfigModule.forRoot({ isGlobal: true }),
    AuthModule,
    EmailModule,
    RedisModule,
    DeviceModule,
    TelemetryModule,
    ScheduleModule.forRoot(),
    AttributesModule,
    RulesModule,
    QueueModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}

