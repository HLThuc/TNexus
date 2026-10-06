import { DeviceModule } from '@/devices/device.module';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { RpcController } from './rpc.controller';
import { RpcService } from './rpc.service';

@Module({
  imports: [DeviceModule, TypeOrmModule.forFeature([RpcPersistent]), RedisModule, RateLimitModule],
  controllers: [RpcController],
  providers: [RpcService],
  exports: [RpcService],
})
export class RpcModule {}
