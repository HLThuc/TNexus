import { DeviceService } from '@/devices/device.service';
import { Device } from '@/devices/entities/device.entity';
import { Event } from '@/events/entities/event.entity';
import { UserEvent } from '@/events/entities/user-event.entity';
import { LocalCacheModule } from '@/local-cache/local-cache.module';
import { RedisModule } from '@/redis/redis.module';
import { User } from '@/users/entities/user.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventWorkerModule } from '../events/event.worker.module';
import { UserWorkerModule } from '../users/user.worker.module';
import { DeviceWorkerService } from './device.worker.service';
@Module({
  imports: [
    TypeOrmModule.forFeature([Device, User, Event, UserEvent]),
    UserWorkerModule,
    EventWorkerModule,
    RedisModule,
    LocalCacheModule,
  ],
  controllers: [],
  exports: [DeviceService, DeviceWorkerService],
  providers: [DeviceService, DeviceWorkerService],
})
export class DeviceWorkerModule {}
