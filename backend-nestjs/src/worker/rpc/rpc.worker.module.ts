import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerService } from './rpc.worker.service';

@Module({
  imports: [TypeOrmModule.forFeature([RpcPersistent]), DeviceWorkerModule],
  exports: [RpcWorkerService],
  providers: [RpcWorkerService],
})
export class RpcWorkerModule {}
