import { AppDataSource } from '@/database/data-source';
import { HealthModule } from '@/health/health.module';
import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KeyvCacheableMemory } from 'cacheable';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { AttributeWorkerModule } from './attributes/attribute.worker.module';
import { AuthWorkerModule } from './auth/auth.worker.module';
import { DeviceWorkerModule } from './devices/device.worker.module';
import { EmailModule } from './email/email.module';
import { MqttWorkerModule } from './mqtt/mqtt.worker.module';
import { QueueWorkerModule } from './queue/queue.worker.module';
import { RpcWorkerModule } from './rpc/rpc.worker.module';
import { TaskWorkerModule } from './tasks/task.worker.module';
import { UserWorkerModule } from './users/user.worker.module';
import { WebsocketModule } from './websockets/websocket.module';

if (process.env.ENVIRONMENT === 'development') {
  dotenv.config({
    path: path.resolve(process.cwd(), '.env'),
    override: true,
  });
}

@Module({
  imports: [
    HealthModule,
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({ ...AppDataSource.options, autoLoadEntities: true }),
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
    MqttWorkerModule,
    TaskWorkerModule,
    DeviceWorkerModule,
    QueueWorkerModule,
    RpcWorkerModule,
    UserWorkerModule,
    WebsocketModule,
    AuthWorkerModule,
    AttributeWorkerModule,
    EmailModule,
  ],
  providers: [],
})
export class WorkerModule {}
