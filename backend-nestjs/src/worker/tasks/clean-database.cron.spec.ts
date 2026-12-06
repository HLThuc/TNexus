import { Attribute } from '@/attributes/entities/attribute.entity';
import { Device } from '@/devices/entities/device.entity';
import { Event } from '@/events/entities/event.entity';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { User } from '@/users/entities/user.entity';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CleanDatabaseCron } from './clean-database.cron';

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type DeleteQbMock = {
  delete: jest.Mock<DeleteQbMock, []>;
  from: jest.Mock<DeleteQbMock, [unknown]>;
  where: jest.Mock<DeleteQbMock, [string, Record<string, unknown>?]>;
  andWhere: jest.Mock<DeleteQbMock, [string, Record<string, unknown>?]>;
  execute: jest.Mock<Promise<{ affected: number }>, []>;
};

function createDeleteQb(): DeleteQbMock {
  const qb: DeleteQbMock = {
    delete: jest.fn<DeleteQbMock, []>(),
    from: jest.fn<DeleteQbMock, [unknown]>(),
    where: jest.fn<DeleteQbMock, [string, Record<string, unknown>?]>(),
    andWhere: jest.fn<DeleteQbMock, [string, Record<string, unknown>?]>(),
    execute: jest.fn<Promise<{ affected: number }>, []>(),
  };
  qb.delete.mockReturnValue(qb);
  qb.from.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.andWhere.mockReturnValue(qb);
  return qb;
}

type RepoMock = {
  createQueryBuilder: jest.Mock<DeleteQbMock, []>;
};

function createRepoMock(): RepoMock {
  return {
    createQueryBuilder: jest.fn<DeleteQbMock, []>(),
  };
}

describe('CleanDatabaseCron', () => {
  let cron: CleanDatabaseCron;
  let module: TestingModule;

  let deviceLatestMetricRepository: RepoMock;
  let userRepository: RepoMock;
  let deviceRepository: RepoMock;
  let attributeRepository: RepoMock;
  let eventRepository: RepoMock;

  let loggerLogSpy: jest.SpyInstance;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(async () => {
    deviceLatestMetricRepository = createRepoMock();
    userRepository = createRepoMock();
    deviceRepository = createRepoMock();
    attributeRepository = createRepoMock();
    eventRepository = createRepoMock();

    module = await Test.createTestingModule({
      providers: [
        CleanDatabaseCron,
        { provide: getRepositoryToken(DeviceLatestMetric), useValue: deviceLatestMetricRepository },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Device), useValue: deviceRepository },
        { provide: getRepositoryToken(Attribute), useValue: attributeRepository },
        { provide: getRepositoryToken(Event), useValue: eventRepository },
      ],
    }).compile();

    cron = module.get<CleanDatabaseCron>(CleanDatabaseCron);

    loggerLogSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(cron).toBeDefined();
  });

  // =========================================================
  // cleanDeviceLatestMetric
  // =========================================================
  describe('cleanDeviceLatestMetric', () => {
    it('should delete soft-deleted metrics older than 30 days and log', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 5 });
      deviceLatestMetricRepository.createQueryBuilder.mockReturnValue(qb);

      await cron.cleanDeviceLatestMetric();

      expect(qb.delete).toHaveBeenCalled();
      expect(qb.from).toHaveBeenCalledWith(DeviceLatestMetric);
      expect(qb.where).toHaveBeenCalledWith('deleted_at IS NOT NULL');
      expect(qb.andWhere).toHaveBeenCalledWith('deleted_at < :thresholdDate', {
        thresholdDate: expect.any(Date) as Date,
      });
      expect(loggerLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('Purged 5 soft-deleted metrics from device_latest_metrics'),
      );
    });
  });

  // =========================================================
  // cleanUsers
  // =========================================================
  describe('cleanUsers', () => {
    it('should delete soft-deleted users older than 30 days and log', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 3 });
      userRepository.createQueryBuilder.mockReturnValue(qb);

      await cron.cleanUsers();

      expect(qb.from).toHaveBeenCalledWith(User);
      expect(qb.where).toHaveBeenCalledWith('deleted_at IS NOT NULL');
      expect(loggerLogSpy).toHaveBeenCalledWith(expect.stringContaining('Purged 3 soft-deleted user from users'));
    });
  });

  // =========================================================
  // cleanDevices
  // =========================================================
  describe('cleanDevices', () => {
    it('should delete soft-deleted devices older than 7 days and log', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 2 });
      deviceRepository.createQueryBuilder.mockReturnValue(qb);

      await cron.cleanDevices();

      expect(qb.from).toHaveBeenCalledWith(Device);
      expect(qb.where).toHaveBeenCalledWith('deleted_at IS NOT NULL');
      expect(loggerLogSpy).toHaveBeenCalledWith(expect.stringContaining('Purged 2 soft-deleted device from devices'));
    });
  });

  // =========================================================
  // cleanAttributes
  // =========================================================
  describe('cleanAttributes', () => {
    it('should delete soft-deleted attributes older than 1 hour and log', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 10 });
      attributeRepository.createQueryBuilder.mockReturnValue(qb);

      await cron.cleanAttributes();

      expect(qb.from).toHaveBeenCalledWith(Attribute);
      expect(qb.where).toHaveBeenCalledWith('deleted_at IS NOT NULL');
      expect(qb.andWhere).toHaveBeenCalledWith('deleted_at < :thresholdHour', {
        thresholdHour: expect.any(Date) as Date,
      });
      expect(loggerLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('Purged 10 soft-deleted metrics from attributes'),
      );
    });
  });

  // =========================================================
  // cleanEvents (batch loop)
  // =========================================================
  describe('cleanEvents', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    it('should return early and not log when no events match', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 0 });
      eventRepository.createQueryBuilder.mockReturnValue(qb);
      loggerLogSpy.mockClear();
      await cron.cleanEvents();

      expect(qb.execute).toHaveBeenCalledTimes(1);
      expect(loggerLogSpy).not.toHaveBeenCalled();
    });

    it('should loop until affected is 0 and log total', async () => {
      const qb = createDeleteQb();
      qb.execute
        .mockResolvedValueOnce({ affected: 2000 })
        .mockResolvedValueOnce({ affected: 2000 })
        .mockResolvedValueOnce({ affected: 500 })
        .mockResolvedValueOnce({ affected: 0 });
      eventRepository.createQueryBuilder.mockReturnValue(qb);

      const promise = cron.cleanEvents();

      // Flush the 100ms delay between iterations
      await jest.runAllTimersAsync();
      await promise;

      expect(qb.execute).toHaveBeenCalledTimes(4);
      expect(loggerLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('Purged total 4500 events from events in batches'),
      );
    });

    it('should use batch limit 2000 in the subquery', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 0 });
      eventRepository.createQueryBuilder.mockReturnValue(qb);

      await cron.cleanEvents();

      const whereCall = qb.where.mock.calls[0][0];
      expect(whereCall).toContain('LIMIT 2000');
      expect(whereCall).toContain('ORDER BY timestamp ASC');
    });

    it('should stop at MAX_ITERATIONS and log error if affected never reaches 0', async () => {
      const qb = createDeleteQb();
      qb.execute.mockResolvedValue({ affected: 2000 }); // always > 0
      eventRepository.createQueryBuilder.mockReturnValue(qb);

      const promise = cron.cleanEvents();
      await jest.runAllTimersAsync();
      await promise;

      // MAX_ITERATIONS = 1000
      expect(qb.execute).toHaveBeenCalledTimes(1000);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('cleanEvents exceeded max iterations'));
    });
  });

  // =========================================================
  // cleanDbAt3am (orchestrator)
  // =========================================================
  describe('cleanDbAt3am', () => {
    it('should call all clean methods in order', async () => {
      const deviceMetricSpy = jest.spyOn(cron, 'cleanDeviceLatestMetric').mockResolvedValue(undefined);
      const usersSpy = jest.spyOn(cron, 'cleanUsers').mockResolvedValue(undefined);
      const devicesSpy = jest.spyOn(cron, 'cleanDevices').mockResolvedValue(undefined);
      const attrsSpy = jest.spyOn(cron, 'cleanAttributes').mockResolvedValue(undefined);
      const eventsSpy = jest.spyOn(cron, 'cleanEvents').mockResolvedValue(undefined);

      await cron.cleanDbAt3am();

      expect(deviceMetricSpy).toHaveBeenCalled();
      expect(usersSpy).toHaveBeenCalled();
      expect(devicesSpy).toHaveBeenCalled();
      expect(attrsSpy).toHaveBeenCalled();
      expect(eventsSpy).toHaveBeenCalled();
    });

    it('should propagate error when any clean method throws', async () => {
      jest.spyOn(cron, 'cleanDeviceLatestMetric').mockRejectedValue(new Error('db down'));

      await expect(cron.cleanDbAt3am()).rejects.toThrow('db down');
    });
  });
});
