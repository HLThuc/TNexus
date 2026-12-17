import { LocalCacheModule } from '@/local-cache/local-cache.module';
import { RedisModule } from '@/redis/redis.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';
import { Device } from './entities/device.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Device]), UserModule, RedisModule, LocalCacheModule],
  exports: [DeviceService],
  controllers: [DeviceController],
  providers: [DeviceService],
})
export class DeviceModule {}
