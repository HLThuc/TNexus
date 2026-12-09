import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { publishWebsocketMessage } from '@/shared/utils/websocket.ultil';
import { UserService } from '@/users/user.service';
import { RedisWebsocketData } from '@/worker/websockets/constants/websocket.data';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { EventData, EventFilterEnum, GetEvent, GetEventResponse, GetEventResponseData } from './constants/event.data';
import { Event } from './entities/event.entity';
import { UserEventPointer } from './entities/user-event-pointer.entity';
import { UserEvent } from './entities/user-event.entity';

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
    private readonly redisService: RedisService,
  ) {}

  /**
   * Get all events for a user
   * @param userId The ID of the user whose events to fetch
   * @param lastId The event ID to start fetching from (for pagination)
   * @param limit Maximum number of events to return
   */
  private async getAllEventOfUsers(userId: string, lastId: string, limit: number): Promise<GetEventResponse> {
    const { count, pointer } = await this.getEventCountOfUser(userId, EventFilterEnum.IS_READ);
    if (!count) return { data: [], count: 0, finalEventId: null };
    const lastEvent = await this.userEventRepository.findOne({
      where: {
        userId,
        eventId: MoreThan(lastId),
      },
      order: { eventId: 'DESC' },
    });
    const rawData = await this.userEventRepository
      .createQueryBuilder('ue')
      .innerJoinAndSelect('ue.event', 'e')
      .select(['e', 'ue.userId', 'ue.isRead', 'ue.eventId'])
      .where(`ue.user_id = :userId`, { userId })
      .andWhere('e.id > :lastId', { lastId })
      .orderBy('e.id', 'ASC')
      .take(limit)
      .getMany();
    const data: GetEventResponseData[] = [];
    const pointerNum = Number(pointer);
    for (const item of rawData) {
      if (!item.event) continue;
      data.push({
        isRead: Number(item.eventId) <= pointerNum || item.isRead,
        ...item.event,
      });
    }
    return {
      data,
      count,
      finalEventId: lastEvent ? lastEvent.eventId : null,
    };
  }

  /**
   * Get read events for a user
   * @param userId The ID of the user whose events to fetch
   * @param lastId The event ID to start fetching from (for pagination)
   * @param limit Maximum number of events to return
   */
  private async getReadEventOfUsers(userId: string, lastId: string, limit: number): Promise<GetEventResponse> {
    const { count, pointer } = await this.getEventCountOfUser(userId, EventFilterEnum.IS_READ);
    if (!count) return { data: [], count: 0, finalEventId: null };
    const lastEvent = await this.userEventRepository
      .createQueryBuilder()
      .where('user_id = :userId', { userId })
      .andWhere('event_id > :lastId', { lastId })
      .andWhere('is_read = TRUE OR :pointer >= event_id', { pointer })
      .orderBy('event_id', 'DESC')
      .getOne();
    const rawData = await this.userEventRepository
      .createQueryBuilder('ue')
      .innerJoinAndSelect('ue.event', 'e')
      .select(['e', 'ue.userId', 'ue.isRead', 'ue.eventId'])
      .where(`ue.user_id = :userId`, { userId })
      .andWhere('e.id > :lastId', { lastId })
      .andWhere(':pointer >= ue.event_id OR is_read = TRUE', { pointer })
      .orderBy('e.id', 'ASC')
      .take(limit)
      .getMany();
    const data: GetEventResponseData[] = [];
    for (const item of rawData) {
      if (!item.event) continue;
      data.push({
        isRead: true,
        ...item.event,
      });
    }
    return {
      data,
      count,
      finalEventId: lastEvent ? lastEvent.eventId : null,
    };
  }

  /**
   * Get unread events for a user
   * @param userId The ID of the user whose events to fetch
   * @param lastId The event ID to start fetching from (for pagination)
   * @param limit Maximum number of events to return
   */
  private async getNotReadEventOfUsers(userId: string, lastId: string, limit: number): Promise<GetEventResponse> {
    const { count, pointer } = await this.getEventCountOfUser(userId, EventFilterEnum.NOT_READ);
    if (Number(pointer) > Number(lastId)) lastId = pointer;
    if (!count) return { data: [], count: 0, finalEventId: null };
    const lastEvent = await this.userEventRepository.findOne({
      where: {
        userId,
        isRead: false,
        eventId: MoreThan(lastId),
      },
      order: { eventId: 'DESC' },
    });
    const rawData = await this.userEventRepository
      .createQueryBuilder('ue')
      .innerJoinAndSelect('ue.event', 'e')
      .select(['e', 'ue.userId', 'ue.isRead', 'ue.eventId'])
      .where(`ue.user_id = :userId`, { userId })
      .andWhere('ue.is_read = FALSE')
      .andWhere('e.id > :lastId', { lastId })
      .orderBy('e.id', 'ASC')
      .take(limit)
      .getMany();
    const data: GetEventResponseData[] = [];
    for (const item of rawData) {
      if (!item.event) continue;
      data.push({
        isRead: false,
        ...item.event,
      });
    }
    return {
      data,
      count,
      finalEventId: lastEvent ? lastEvent.eventId : null,
    };
  }

  /**
   * Get events for a user based on filter criteria
   * @param queryData Query parameters including limit, filter type and last event ID
   * @param userId The ID of the user whose events to fetch
   */
  async getEventsOfUser(queryData: GetEvent, userId: string): Promise<GetEventResponse> {
    const limit = queryData.limit || 30;
    const filter: EventFilterEnum = queryData.filter || EventFilterEnum.ALL;
    const lastId = queryData.lastId || '0';
    if (filter === EventFilterEnum.IS_READ) {
      return this.getReadEventOfUsers(userId, lastId, limit);
    } else if (filter === EventFilterEnum.NOT_READ) {
      return this.getNotReadEventOfUsers(userId, lastId, limit);
    }
    return this.getAllEventOfUsers(userId, lastId, limit);
  }

  /**
   * Get count of events for a user based on filter criteria
   * @param userId The ID of the user whose event count to fetch
   * @param filter Filter type (ALL, IS_READ, NOT_READ)
   */
  async getEventCountOfUser(userId: string, filter: EventFilterEnum): Promise<{ pointer: string; count: number }> {
    let isReadSql = '';
    const eventPointer = await this.userEventPointerRepo.findOne({
      where: { userId },
    });
    const pointer = eventPointer ? eventPointer.lastEventId : '0';
    if (filter === EventFilterEnum.IS_READ) isReadSql = 'AND (is_read = TRUE OR event_id <= $2)';
    else if (filter === EventFilterEnum.NOT_READ) isReadSql = 'AND event_id > $2 AND is_read = FALSE';
    const countRaw: { count: string }[] = await this.userEventRepository.query(
      `
        SELECT COUNT(*) FROM (
          SELECT 1 FROM user_events
          WHERE user_id = $1 ${isReadSql}
          LIMIT 100
        )`,
      filter === EventFilterEnum.ALL ? [userId] : [userId, pointer],
    );
    if (!countRaw.length || !countRaw[0].count) return { pointer, count: 0 };
    return { pointer, count: Number(countRaw[0].count) };
  }

  /**
   * Mark an event as read for a user
   * @param userId The ID of the user
   * @param eventId The ID of the event to mark as read
   */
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

  /**
   * Push a new event to the user's timeline
   * @param event The event data to push
   * @param userId The ID of the user who triggered this event
   */
  async pushEvent(event: EventData, userId: string): Promise<void> {
    const savedEvent = await this.eventRepository.save(event);
    const userIds = await this.userService.getIdAndManagerIds(userId, true);
    const now = new Date();
    const userEvents: Partial<UserEvent>[] = userIds.map((userId) =>
      this.userEventRepository.create({
        userId,
        eventId: savedEvent.id,
        timestamp: now,
      }),
    );
    await this.userEventRepository.save(userEvents);
    const wsMessage: RedisWebsocketData = {
      topics: userIds,
      payload: JSON.stringify(savedEvent),
    };
    await publishWebsocketMessage(this.redisService, 'EVENT', wsMessage);
  }

  /**
   * Mark all events up to a certain ID as read for the current user
   * @param currentUser The JWT payload of the current user
   * @param uptoId The event ID up to which to mark events as read
   */
  async markAllAsRead(currentUser: JwtPayload, uptoId: string): Promise<void> {
    await this.userEventPointerRepo
      .createQueryBuilder('uep')
      .insert()
      .values({ userId: currentUser.id, lastEventId: uptoId })
      .orUpdate(['last_event_id'], ['user_id'], {
        overwriteCondition: {
          where: `EXCLUDED.last_event_id > uep.last_event_id`,
        },
      })
      .execute();
    // await this.userEventPointerRepo.query(
    //   `INSERT INTO "user_event_pointers" ("user_id", "last_event_id")
    //   VALUES ($1, $2)
    //   ON CONFLICT ("user_id") DO UPDATE
    //   SET "last_event_id" = EXCLUDED."last_event_id"
    //   WHERE EXCLUDED.last_event_id > user_event_pointers.last_event_id`,
    //   [currentUser.id, uptoId],
    // );
  }
}
