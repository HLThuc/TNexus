import { Attribute } from '@/attributes/entities/attribute.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributeWorkerService } from './attribute.worker.service';

@Module({
  imports: [TypeOrmModule.forFeature([Attribute])],
  exports: [AttributeWorkerService],
  providers: [AttributeWorkerService],
})
export class AttributeWorkerModule {}
