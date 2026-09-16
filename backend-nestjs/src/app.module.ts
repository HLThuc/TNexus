import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributesModule } from './attributes/attribute.module';
import { AuthModule } from './auth/auth.module';
import { AppDataSource } from './database/data-source';
import { SeedModule } from './database/seed.module';
import { DeviceModule } from './devices/device.module';
import { EmailModule } from './email/email.module';
import { QueueModule } from './queue/queue.module';
import { RedisModule } from './redis/redis.module';
import { RulesModule } from './rules/rule.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { UserModule } from './users/user.module';
import { WebsocketModule } from './websockets/websocket.module';
import { MqttModule } from './mqtt/mqtt.module';
import { RpcModule } from './rpc/rpc.module';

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
    EventEmitterModule.forRoot(),
    RedisModule,
    DeviceModule,
    TelemetryModule,
    ScheduleModule.forRoot(),
    AttributesModule,
    RulesModule,
    QueueModule,
    WebsocketModule,
    MqttModule,
    RpcModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
