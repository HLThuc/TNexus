import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { RpcService } from '@/rpc/rpc.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';

@Module({
  imports: [TypeOrmModule.forFeature([RpcPersistent]), DeviceWorkerModule],
  exports: [RpcService],
  providers: [RpcService],
})
export class RpcWorkerModule {}
