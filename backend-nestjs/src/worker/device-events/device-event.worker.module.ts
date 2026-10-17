import { DeviceEventService } from '@/device-events/device-event.service';
import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { UserDeviceEvent } from '@/device-events/entities/user-device-event.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserWorkerModule } from '../users/user.worker.module';

@Module({
  imports: [TypeOrmModule.forFeature([DeviceEvent, UserDeviceEvent]), UserWorkerModule],
  exports: [DeviceEventService],
  providers: [DeviceEventService],
})
export class DeviceEventWorkerModule {}
