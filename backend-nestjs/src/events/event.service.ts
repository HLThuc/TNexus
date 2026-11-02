import { JwtPayload } from '@/auth/constants/auth.data';
import { UserService } from '@/users/user.service';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { EventData, GetEvent } from './constants/event.data';
import { Event } from './entities/event.entity';
import { UserEventPointer } from './entities/user-event-pointer.entity';
import { UserEvent } from './entities/user-event.entity';
import { EventEvent } from './events/event.event';

@Injectable()
export class EventService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(UserEvent)
    private readonly userEventRepository: Repository<UserEvent>,
    @InjectRepository(UserEventPointer)
    private readonly userEventPointerRepo: Repository<UserEventPointer>,
    private readonly userService: UserService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async getEventsOfUsers(
    queryData: GetEvent,
    currentUser: JwtPayload,
  ): Promise<{ data: Event[]; count: number; lastId: string | null }> {
    if (queryData.userId) await this.userService.validateUserManager(currentUser, queryData.userId);
    const userId = queryData.userId || currentUser.id;
    const limit = queryData.limit || 30;
    let lastId = queryData.lastId || '0';
    const eventPointer = await this.userEventPointerRepo.findOne({
      where: { userId },
    });
    if (eventPointer && eventPointer.lastEventId > lastId) lastId = eventPointer.lastEventId;
    const countRaw: { count: string }[] = await this.userEventRepository.query(
      `
        SELECT COUNT(*) FROM (
          SELECT 1 FROM user_events
          WHERE user_id = $1 AND is_read = FALSE AND event_id > $2
          LIMIT 100
        )`,
      [userId, lastId],
    );
    if (!countRaw.length || !countRaw[0].count) return { data: [], count: 0, lastId: null };
    const count = Number(countRaw[0].count);
    const lastEvent = await this.userEventRepository.findOne({
      where: {
        userId,
        isRead: false,
        eventId: MoreThan(lastId),
      },
      order: { eventId: 'DESC' },
    });
    const data = await this.eventRepository
      .createQueryBuilder('e')
      .innerJoin('e.userEvents', 'ue')
      .where('ue.user_id = :userId', { userId })
      .andWhere('ue.is_read = FALSE')
      .andWhere('e.id > :lastId', { lastId })
      .orderBy('e.id', 'ASC')
      .take(limit)
      .getMany();
    return {
      data,
      count,
      lastId: lastEvent ? lastEvent.eventId : null,
    };
  }

  async setEventToRead(userId: string, eventId: string): Promise<boolean> {
    const result = await this.userEventRepository.update(
      {
        userId,
        eventId,
        isRead: false,
      },
      {
        isRead: true,
      },
    );
    if (result.affected === 1) {
      return true;
    }
    return false;
  }

  async pushEvent(event: EventData, userId: string): Promise<void> {
    const savedEvent = await this.eventRepository.save(event);
    const userIds = await this.userService.getIdAndManagerIds(userId);
    const now = new Date();
    const userEvents: Partial<UserEvent>[] = userIds.map((userId) =>
      this.userEventRepository.create({
        userId,
        eventId: savedEvent.id,
        timestamp: now,
      }),
    );
    await this.userEventRepository.save(userEvents);
    this.eventEmitter.emit(
      EventEvent.EVENT,
      new EventEvent({
        event: savedEvent,
        userIds,
      }),
    );
  }

  async markAllAsRead(currentUser: JwtPayload, uptoId: string): Promise<void> {
    await this.userEventPointerRepo.query(
      `INSERT INTO "user_event_pointers" ("user_id", "last_event_id")
      VALUES ($1, $2)
      ON CONFLICT ("user_id") DO UPDATE
      SET "last_event_id" = EXCLUDED."last_event_id"
      WHERE EXCLUDED.last_event_id > user_event_pointers.last_event_id`,
      [currentUser.id, uptoId],
    );
  }
}
