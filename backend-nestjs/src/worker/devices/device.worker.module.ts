import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { UserDeviceEvent } from '@/device-events/entities/user-device-event.entity';
import { DeviceService } from '@/devices/device.service';
import { Device } from '@/devices/entities/device.entity';
import { DeviceEventListener } from '@/devices/events/device-event.listener';
import { RedisModule } from '@/redis/redis.module';
import { User } from '@/users/entities/user.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceEventWorkerModule } from '../device-events/device-event.worker.module';
import { UserWorkerModule } from '../users/user.worker.module';
@Module({
  imports: [
    TypeOrmModule.forFeature([Device, User, DeviceEvent, UserDeviceEvent]),
    RedisModule,
    UserWorkerModule,
    DeviceEventWorkerModule,
  ],
  controllers: [],
  exports: [DeviceService],
  providers: [DeviceService, DeviceEventListener],
})
export class DeviceWorkerModule {}
