import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceEventController } from './device-event.controller';
import { DeviceEventService } from './device-event.service';
import { DeviceEvent } from './entities/device-event.entity';

@Module({
  imports: [TypeOrmModule.forFeature([DeviceEvent]), UserModule],
  controllers: [DeviceEventController],
  providers: [DeviceEventService],
  exports: [DeviceEventService],
})
export class DeviceEventsModule {}
