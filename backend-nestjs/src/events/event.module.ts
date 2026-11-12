import { RedisModule } from '@/redis/redis.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from './entities/event.entity';
import { UserEventPointer } from './entities/user-event-pointer.entity';
import { UserEvent } from './entities/user-event.entity';
import { EventController } from './event.controller';
import { EventService } from './event.service';
import { EventListener } from './listeners/event.listener';

@Module({
  imports: [TypeOrmModule.forFeature([Event, UserEvent, UserEventPointer]), UserModule, RedisModule],
  controllers: [EventController],
  providers: [EventService, EventListener],
  exports: [EventService],
})
export class EventModule {}
