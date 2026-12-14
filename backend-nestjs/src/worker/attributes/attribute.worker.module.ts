import { AttributeService } from '@/attributes/attribute.service';
import { Attribute } from '@/attributes/entities/attribute.entity';
import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RuleWorkerModule } from '../rules/rule.worker.module';
import { AttributeWorkerService } from './attribute.worker.service';

@Module({
  imports: [TypeOrmModule.forFeature([Attribute]), RuleWorkerModule, DeviceWorkerModule, RedisModule],
  exports: [AttributeWorkerService, AttributeService],
  providers: [AttributeWorkerService, AttributeService],
})
export class AttributeWorkerModule {}
