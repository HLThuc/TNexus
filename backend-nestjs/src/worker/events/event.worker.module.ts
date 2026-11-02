import { Event } from '@/events/entities/event.entity';
import { UserEventPointer } from '@/events/entities/user-event-pointer.entity';
import { UserEvent } from '@/events/entities/user-event.entity';
import { EventService } from '@/events/event.service';
import { RedisModule } from '@/redis/redis.module';
import { EventListener } from '@/worker/events/listeners/event.listener';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserWorkerModule } from '../users/user.worker.module';

@Module({
  imports: [TypeOrmModule.forFeature([Event, UserEvent, UserEventPointer]), UserWorkerModule, RedisModule],
  exports: [EventService],
  providers: [EventService, EventListener],
})
export class EventWorkerModule {}
