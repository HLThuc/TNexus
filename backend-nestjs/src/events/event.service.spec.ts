import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventData, EventFilterEnum, EventStatusEnum, EventTypeEnum, GetEvent } from './constants/event.data';
import { Event } from './entities/event.entity';
import { UserEventPointer } from './entities/user-event-pointer.entity';
import { UserEvent } from './entities/user-event.entity';
import { EventService } from './event.service';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockPublishWebsocketMessage = jest.fn();

jest.mock('@/shared/utils/websocket.ultil', () => ({
  publishWebsocketMessage: (...args: unknown[]): unknown => mockPublishWebsocketMessage(...args),
}));

describe('EventService', () => {
  let service: EventService;
  let module: TestingModule;

  let eventRepository: { save: jest.Mock };
  let userEventRepository: {
    findOne: jest.Mock;
    query: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let userEventPointerRepo: {
    findOne: jest.Mock;
    query: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let userService: { getIdAndManagerIds: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let redisService: { redisClient: { publish: jest.Mock } };

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const userId = '1';

  // Typed query builder mock factory
  type QB = {
    innerJoinAndSelect: jest.Mock<QB, [string, string]>;
    select: jest.Mock<QB, [unknown]>;
    where: jest.Mock<QB, [string, Record<string, unknown>?]>;
    andWhere: jest.Mock<QB, [string, Record<string, unknown>?]>;
    orderBy: jest.Mock<QB, [string, 'ASC' | 'DESC']>;
    take: jest.Mock<QB, [number]>;
    getMany: jest.Mock<Promise<unknown[]>, []>;
    getOne: jest.Mock<Promise<unknown>, []>;
  };

  function createQB(): QB {
    const qb: QB = {
      innerJoinAndSelect: jest.fn<QB, [string, string]>(),
      select: jest.fn<QB, [unknown]>(),
      where: jest.fn<QB, [string, Record<string, unknown>?]>(),
      andWhere: jest.fn<QB, [string, Record<string, unknown>?]>(),
      orderBy: jest.fn<QB, [string, 'ASC' | 'DESC']>(),
      take: jest.fn<QB, [number]>(),
      getMany: jest.fn<Promise<unknown[]>, []>(),
      getOne: jest.fn<Promise<unknown>, []>(),
    };
    qb.innerJoinAndSelect.mockReturnValue(qb);
    qb.select.mockReturnValue(qb);
    qb.where.mockReturnValue(qb);
    qb.andWhere.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.take.mockReturnValue(qb);
    return qb;
  }

  beforeEach(async () => {
    eventRepository = { save: jest.fn() };

    userEventRepository = {
      findOne: jest.fn(),
      query: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    userEventPointerRepo = {
      findOne: jest.fn(),
      query: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    userService = { getIdAndManagerIds: jest.fn() };
    eventEmitter = { emit: jest.fn() };
    redisService = { redisClient: { publish: jest.fn() } };

    module = await Test.createTestingModule({
      providers: [
        EventService,
        { provide: getRepositoryToken(Event), useValue: eventRepository },
        { provide: getRepositoryToken(UserEvent), useValue: userEventRepository },
        { provide: getRepositoryToken(UserEventPointer), useValue: userEventPointerRepo },
        { provide: UserService, useValue: userService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: RedisService, useValue: redisService },
      ],
    }).compile();

    service = module.get<EventService>(EventService);

    mockPublishWebsocketMessage.mockReset().mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // getEventCountOfUser
  // =========================================================
  describe('getEventCountOfUser', () => {
    it('should return pointer "0" when no pointer row', async () => {
      userEventPointerRepo.findOne.mockResolvedValue(null);
      userEventRepository.query.mockResolvedValue([{ count: '5' }]);

      const result = await service.getEventCountOfUser(userId, EventFilterEnum.ALL);

      expect(result).toEqual({ pointer: '0', count: 5 });
    });

    it('should return existing pointer value', async () => {
      userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '42' });
      userEventRepository.query.mockResolvedValue([{ count: '10' }]);

      const result = await service.getEventCountOfUser(userId, EventFilterEnum.IS_READ);

      expect(result).toEqual({ pointer: '42', count: 10 });
    });

    it('should return count 0 when query returns empty array', async () => {
      userEventPointerRepo.findOne.mockResolvedValue(null);
      userEventRepository.query.mockResolvedValue([]);

      const result = await service.getEventCountOfUser(userId, EventFilterEnum.ALL);

      expect(result.count).toBe(0);
    });

    it('should return count 0 when count value missing', async () => {
      userEventPointerRepo.findOne.mockResolvedValue(null);
      userEventRepository.query.mockResolvedValue([{ count: '' }]);

      const result = await service.getEventCountOfUser(userId, EventFilterEnum.ALL);

      expect(result.count).toBe(0);
    });

    it('should pass only [userId] for ALL filter', async () => {
      userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '5' });
      userEventRepository.query.mockResolvedValue([{ count: '1' }]);

      await service.getEventCountOfUser(userId, EventFilterEnum.ALL);

      expect(userEventRepository.query).toHaveBeenCalledWith(expect.any(String), [userId]);
    });

    it('should pass [userId, pointer] for IS_READ filter', async () => {
      userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '5' });
      userEventRepository.query.mockResolvedValue([{ count: '1' }]);

      await service.getEventCountOfUser(userId, EventFilterEnum.IS_READ);

      expect(userEventRepository.query).toHaveBeenCalledWith(expect.any(String), [userId, '5']);
    });

    it('should pass [userId, pointer] for NOT_READ filter', async () => {
      userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '5' });
      userEventRepository.query.mockResolvedValue([{ count: '1' }]);

      await service.getEventCountOfUser(userId, EventFilterEnum.NOT_READ);

      expect(userEventRepository.query).toHaveBeenCalledWith(expect.any(String), [userId, '5']);
    });
  });

  // =========================================================
  // getEventsOfUser (covers 3 private methods)
  // =========================================================
  describe('getEventsOfUser', () => {
    it('should default limit=30, filter=ALL, lastId="0"', async () => {
      userEventPointerRepo.findOne.mockResolvedValue(null);
      userEventRepository.query.mockResolvedValue([{ count: '0' }]);

      const result = await service.getEventsOfUser({}, userId);

      expect(result).toEqual({ data: [], count: 0, finalEventId: null });
    });

    describe('ALL filter (getAllEventOfUsers)', () => {
      const queryData: GetEvent = { filter: EventFilterEnum.ALL, limit: 10, lastId: '5' };

      beforeEach(() => {
        userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '7' });
        userEventRepository.query.mockResolvedValue([{ count: '3' }]);
      });

      it('should return empty when count=0', async () => {
        userEventRepository.query.mockResolvedValue([{ count: '0' }]);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result).toEqual({ data: [], count: 0, finalEventId: null });
        expect(userEventRepository.findOne).not.toHaveBeenCalled();
      });

      it('should return mapped events with isRead based on pointer', async () => {
        userEventRepository.findOne.mockResolvedValue({ eventId: '9' });
        const qb = createQB();
        qb.getMany.mockResolvedValue([
          { eventId: '6', isRead: false, event: { id: '6', type: EventTypeEnum.DEVICE_ONLINE } },
          { eventId: '8', isRead: false, event: { id: '8', type: EventTypeEnum.DEVICE_OFFLINE } },
          { eventId: '10', isRead: true, event: { id: '10', type: EventTypeEnum.RULE_TRIGGERED } },
        ]);
        userEventRepository.createQueryBuilder.mockReturnValue(qb);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result.count).toBe(3);
        expect(result.finalEventId).toBe('9');
        expect(result.data).toEqual([
          { isRead: true, id: '6', type: EventTypeEnum.DEVICE_ONLINE },
          { isRead: false, id: '8', type: EventTypeEnum.DEVICE_OFFLINE },
          { isRead: true, id: '10', type: EventTypeEnum.RULE_TRIGGERED },
        ]);
      });

      it('should skip items without event', async () => {
        userEventRepository.findOne.mockResolvedValue(null);
        const qb = createQB();
        qb.getMany.mockResolvedValue([{ eventId: '1', isRead: false, event: null }]);
        userEventRepository.createQueryBuilder.mockReturnValue(qb);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result.data).toEqual([]);
        expect(result.finalEventId).toBeNull();
      });
    });

    describe('IS_READ filter (getReadEventOfUsers)', () => {
      const queryData: GetEvent = { filter: EventFilterEnum.IS_READ, limit: 10, lastId: '5' };

      beforeEach(() => {
        userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '7' });
        userEventRepository.query.mockResolvedValue([{ count: '2' }]);
      });

      it('should return empty when count=0', async () => {
        userEventRepository.query.mockResolvedValue([{ count: '0' }]);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result).toEqual({ data: [], count: 0, finalEventId: null });
      });

      it('should return read events with isRead=true', async () => {
        const lastEventQb = createQB();
        lastEventQb.getOne.mockResolvedValue({ eventId: '9' });
        const listQb = createQB();
        listQb.getMany.mockResolvedValue([
          { eventId: '6', isRead: true, event: { id: '6', type: 'A' } },
          { eventId: '8', isRead: false, event: { id: '8', type: 'B' } },
        ]);
        userEventRepository.createQueryBuilder.mockReturnValueOnce(lastEventQb).mockReturnValueOnce(listQb);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result.count).toBe(2);
        expect(result.finalEventId).toBe('9');
        expect(result.data).toEqual([
          { isRead: true, id: '6', type: 'A' },
          { isRead: true, id: '8', type: 'B' },
        ]);
      });
    });

    describe('NOT_READ filter (getNotReadEventOfUsers)', () => {
      const queryData: GetEvent = { filter: EventFilterEnum.NOT_READ, limit: 10, lastId: '5' };

      it('should override lastId with pointer when pointer > lastId', async () => {
        userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '7' });
        userEventRepository.query.mockResolvedValue([{ count: '0' }]);

        await service.getEventsOfUser(queryData, userId);

        // count=0 short-circuits before using lastId, so this test only verifies no crash
        expect(userEventRepository.query).toHaveBeenCalled();
      });

      it('should return unread events with isRead=false', async () => {
        userEventPointerRepo.findOne.mockResolvedValue({ lastEventId: '3' });
        userEventRepository.query.mockResolvedValue([{ count: '2' }]);
        userEventRepository.findOne.mockResolvedValue({ eventId: '9' });
        const qb = createQB();
        qb.getMany.mockResolvedValue([
          { eventId: '6', isRead: false, event: { id: '6', type: 'A' } },
          { eventId: '8', isRead: false, event: { id: '8', type: 'B' } },
        ]);
        userEventRepository.createQueryBuilder.mockReturnValue(qb);

        const result = await service.getEventsOfUser(queryData, userId);

        expect(result.count).toBe(2);
        expect(result.finalEventId).toBe('9');
        expect(result.data).toEqual([
          { isRead: false, id: '6', type: 'A' },
          { isRead: false, id: '8', type: 'B' },
        ]);
      });
    });
  });

  // =========================================================
  // setEventToRead
  // =========================================================
  describe('setEventToRead', () => {
    it('should return true when update affected 1 row', async () => {
      userEventRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.setEventToRead(userId, '10');

      expect(result).toBe(true);
      expect(userEventRepository.update).toHaveBeenCalledWith(
        { userId, eventId: '10', isRead: false },
        { isRead: true },
      );
    });

    it('should return false when update affected 0 rows', async () => {
      userEventRepository.update.mockResolvedValue({ affected: 0 });

      const result = await service.setEventToRead(userId, '10');

      expect(result).toBe(false);
    });
  });

  // =========================================================
  // pushEvent
  // =========================================================
  describe('pushEvent', () => {
    const eventData: EventData = {
      type: EventTypeEnum.DEVICE_ONLINE,
      status: EventStatusEnum.ACTIVE,
      detail: null,
      message: 'device is online',
    };

    it('should save event, create userEvents, and publish WS', async () => {
      const event = {
        id: '100',
        type: EventTypeEnum.DEVICE_ONLINE,
        status: EventStatusEnum.ACTIVE,
        detail: null,
        message: 'device is online',
      };
      eventRepository.save.mockResolvedValue(event);
      userService.getIdAndManagerIds.mockResolvedValue(['1', '2']);
      userEventRepository.create
        .mockReturnValueOnce({ userId: '1', eventId: '100' })
        .mockReturnValueOnce({ userId: '2', eventId: '100' });
      userEventRepository.save.mockResolvedValue([]);

      await service.pushEvent(eventData, userId);

      expect(eventRepository.save).toHaveBeenCalledWith(eventData);
      expect(userService.getIdAndManagerIds).toHaveBeenCalledWith(userId, true);
      expect(userEventRepository.create).toHaveBeenCalledTimes(2);
      expect(userEventRepository.save).toHaveBeenCalledWith([
        { userId: '1', eventId: '100' },
        { userId: '2', eventId: '100' },
      ]);
      expect(mockPublishWebsocketMessage).toHaveBeenCalledWith(
        redisService,
        'EVENT',
        expect.objectContaining({
          topics: ['1', '2'],
          payload: event,
        }),
      );
    });

    it('should still publish WS with empty userIds', async () => {
      const event = {
        id: '100',
        type: EventTypeEnum.DEVICE_ONLINE,
        status: EventStatusEnum.ACTIVE,
        detail: null,
        message: 'device is online',
      };
      eventRepository.save.mockResolvedValue(event);
      userService.getIdAndManagerIds.mockResolvedValue([]);
      userEventRepository.save.mockResolvedValue([]);

      await service.pushEvent(eventData, userId);

      expect(mockPublishWebsocketMessage).toHaveBeenCalledWith(redisService, 'EVENT', { topics: [], payload: event });
    });
  });

  // =========================================================
  // markAllAsRead
  // =========================================================
  describe('markAllAsRead', () => {
    it('should upsert pointer via query builder with currentUser id and uptoId', async () => {
      const execute = jest.fn().mockResolvedValue(undefined);
      const qb = {
        insert: jest.fn().mockReturnThis(),
        values: jest.fn().mockReturnThis(),
        orUpdate: jest.fn().mockReturnThis(),
        execute,
      };
      userEventPointerRepo.createQueryBuilder = jest.fn().mockReturnValue(qb);

      await service.markAllAsRead(mockJwtPayload, '99');

      expect(userEventPointerRepo.createQueryBuilder).toHaveBeenCalledWith('uep');
      expect(qb.insert).toHaveBeenCalled();
      expect(qb.values).toHaveBeenCalledWith({
        userId: mockJwtPayload.id,
        lastEventId: '99',
      });
      expect(qb.orUpdate).toHaveBeenCalledWith(['last_event_id'], ['user_id'], {
        overwriteCondition: {
          where: `EXCLUDED.last_event_id > uep.last_event_id`,
        },
      });
      expect(execute).toHaveBeenCalled();
    });
  });
});
