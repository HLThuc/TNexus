import { DeviceEventsModule } from '@/device-events/device-event.module';
import { RedisModule } from '@/redis/redis.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';
import { Device } from './entities/device.entity';
import { DeviceEventListener } from './events/device-event.listener';

@Module({
  imports: [TypeOrmModule.forFeature([Device]), UserModule, RedisModule, DeviceEventsModule],
  exports: [DeviceService],
  controllers: [DeviceController],
  providers: [DeviceService, DeviceEventListener],
})
export class DeviceModule {}
