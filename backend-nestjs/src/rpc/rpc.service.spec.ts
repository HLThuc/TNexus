import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { BadRequestException, NotFoundException, RequestTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { RpcPersistentStatusEnum, RpcRequest } from './constants/rpc.data';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { RpcService } from './rpc.service';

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
const mockMqttRpc = jest.fn();
const mockSaveRpcPersistentId = jest.fn();
const mockRandomUUID = jest.fn();

jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: {
    rpc: (...args: unknown[]): unknown => mockMqttRpc(...args),
  },
}));

jest.mock('@/shared/utils/rpc.util', () => ({
  RpcPersistentUtil: {
    saveRpcPersistentId: (...args: unknown[]): unknown => mockSaveRpcPersistentId(...args),
  },
}));

jest.mock('crypto', () => {
  const actual: Record<string, unknown> = jest.requireActual('crypto');
  return {
    ...actual,
    randomUUID: (...args: unknown[]): unknown => mockRandomUUID(...args),
  };
});

describe('RpcService', () => {
  let service: RpcService;
  let module: TestingModule;

  let configService: { get: jest.Mock };
  let deviceService: {
    validateDeviceOwnership: jest.Mock;
    getStatusById: jest.Mock;
  };
  let redisService: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let rpcPersistentRepository: {
    create: jest.Mock;
    save: jest.Mock;
    count: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let eventEmitter: { emit: jest.Mock };

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockDevice = {
    id: 'dev-1',
    userId: '2',
    name: 'device 1',
    token: 'token-1',
    status: DeviceStatusEnum.ONLINE,
  };

  const deviceId = 'dev-1';

  const mockRpcRequest: RpcRequest = {
    data: { cmd: 'ping' },
    timeout: 5,
    persistent: false,
  };

  beforeEach(async () => {
    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'RPC_PERSISTENT_MAX_QUEUED') return defaultValue ?? 5;
        return defaultValue;
      }),
    };

    deviceService = {
      validateDeviceOwnership: jest.fn().mockResolvedValue(mockDevice),
      getStatusById: jest.fn().mockResolvedValue(DeviceStatusEnum.ONLINE),
    };

    redisService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };

    rpcPersistentRepository = {
      create: jest.fn(),
      save: jest.fn(),
      count: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      delete: jest.fn(),
    };

    dataSource = { transaction: jest.fn() };
    eventEmitter = { emit: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        RpcService,
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: DeviceService, useValue: deviceService },
        { provide: RedisService, useValue: redisService },
        { provide: getRepositoryToken(RpcPersistent), useValue: rpcPersistentRepository },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<RpcService>(RpcService);
    service.onModuleInit();

    mockMqttRpc.mockReset();
    mockSaveRpcPersistentId.mockReset().mockResolvedValue(undefined);
    mockRandomUUID.mockReset().mockReturnValue('uuid-1');
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit
  // =========================================================
  describe('onModuleInit', () => {
    it('should load maxQueued from config', () => {
      expect(configService.get).toHaveBeenCalledWith('RPC_PERSISTENT_MAX_QUEUED', 5);
    });
  });

  // =========================================================
  // sendRpcOnewayRequest
  // =========================================================
  describe('sendRpcOnewayRequest', () => {
    it('should validate ownership then publish via MQTT (non-persistent)', async () => {
      const result = await service.sendRpcOnewayRequest(deviceId, mockRpcRequest, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
      expect(mockMqttRpc).toHaveBeenCalledWith(eventEmitter, mockDevice.token, false, 'uuid-1', mockRpcRequest.data);
      expect(result).toBeUndefined();
    });

    it('should save persistent and return id (persistent)', async () => {
      const persistentRequest: RpcRequest = { ...mockRpcRequest, persistent: true };
      const savedEntity = { id: 'rpc-1', timeout: 5 } as RpcPersistent;
      // device online -> repo.save path
      rpcPersistentRepository.create.mockReturnValue(savedEntity);
      rpcPersistentRepository.save.mockResolvedValue(savedEntity);

      const result = await service.sendRpcOnewayRequest(deviceId, persistentRequest, mockJwtPayload);

      expect(rpcPersistentRepository.save).toHaveBeenCalled();
      expect(mockMqttRpc).not.toHaveBeenCalled();
      expect(result).toBe('rpc-1');
    });
  });

  // =========================================================
  // sendRpcTwowayRequest
  // =========================================================
  describe('sendRpcTwowayRequest', () => {
    it('should save persistent, cache id, publish MQTT and return id', async () => {
      const persistentRequest: RpcRequest = { ...mockRpcRequest, persistent: true };
      const savedEntity = { id: 'rpc-1', timeout: 5 } as RpcPersistent;
      rpcPersistentRepository.create.mockReturnValue(savedEntity);
      rpcPersistentRepository.save.mockResolvedValue(savedEntity);

      const result = await service.sendRpcTwowayRequest(deviceId, persistentRequest, mockJwtPayload);

      expect(mockSaveRpcPersistentId).toHaveBeenCalledWith(redisService, 'rpc-1', 5);
      expect(mockMqttRpc).toHaveBeenCalledWith(eventEmitter, mockDevice.token, true, 'rpc-1', persistentRequest.data);
      expect(result).toEqual({ id: 'rpc-1' });
    });

    it('should resolve when handleResponse is called before timeout', async () => {
      mockMqttRpc.mockImplementation((_emitter: unknown, _token: string, _twoWay: boolean, rpcId: string) => {
        // At this point, pendingRequests.set(rpcId, ...) has already run
        service.handleResponse(rpcId, { pong: true });
      });

      const result = await service.sendRpcTwowayRequest(deviceId, mockRpcRequest, mockJwtPayload);

      expect(result).toEqual({ data: { pong: true } });
      expect(mockMqttRpc).toHaveBeenCalledWith(eventEmitter, mockDevice.token, true, 'uuid-1', mockRpcRequest.data);
    });

    it('should reject with RequestTimeoutException on timeout', async () => {
      jest.useFakeTimers();

      // Signal that runs AFTER setTimeout + pendingRequests.set in the executor
      let executorReady: () => void = () => {};
      const ready = new Promise<void>((resolve) => {
        executorReady = resolve;
      });
      mockMqttRpc.mockImplementation(() => {
        executorReady();
      });

      const promise = service.sendRpcTwowayRequest(deviceId, mockRpcRequest, mockJwtPayload);

      // Wait until the executor has registered the timer
      await ready;

      // Now the timer definitely exists -> advancing is deterministic
      jest.advanceTimersByTime(mockRpcRequest.timeout * 1000 + 1);

      await expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
    });

    it('should cap timeout at maxTimeout (20s)', async () => {
      jest.useFakeTimers();

      let executorReady: () => void = () => {};
      const ready = new Promise<void>((resolve) => {
        executorReady = resolve;
      });
      mockMqttRpc.mockImplementation(() => {
        executorReady();
      });

      const longRequest: RpcRequest = { ...mockRpcRequest, timeout: 999 };
      const promise = service.sendRpcTwowayRequest(deviceId, longRequest, mockJwtPayload);

      await ready;

      // Should NOT fire at 19_999ms (maxTimeout = 20_000)
      jest.advanceTimersByTime(19_999);
      // promise still pending -> no rejection yet
      // (we can't easily assert "still pending" without racing; skip)

      jest.advanceTimersByTime(2); // total 20_001 > maxTimeout
      await expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
    });
  });

  // =========================================================
  // handleResponse
  // =========================================================
  describe('handleResponse', () => {
    it('should do nothing when rpcId is not pending', () => {
      expect(() => service.handleResponse('unknown', {})).not.toThrow();
    });

    it('should resolve pending request when handleResponse is called', async () => {
      // Signal that fires after setTimeout + pendingRequests.set in the executor
      let executorReady: () => void = () => {};
      const ready = new Promise<void>((resolve) => {
        executorReady = resolve;
      });
      mockMqttRpc.mockImplementation(() => {
        executorReady();
      });

      const promise = service.sendRpcTwowayRequest(deviceId, mockRpcRequest, mockJwtPayload);

      // Wait until the pending entry exists
      await ready;

      service.handleResponse('uuid-1', 'result');

      await expect(promise).resolves.toEqual({ data: 'result' });
    });
  });

  // =========================================================
  // saveRpcPersistent (via sendRpcOnewayRequest persistent path)
  // =========================================================
  describe('saveRpcPersistent behavior (via sendRpcOnewayRequest)', () => {
    const persistentRequest: RpcRequest = { ...mockRpcRequest, persistent: true };

    it('should save directly when device is ONLINE', async () => {
      deviceService.getStatusById.mockResolvedValue(DeviceStatusEnum.ONLINE);
      const savedEntity = { id: 'rpc-1' } as RpcPersistent;
      rpcPersistentRepository.create.mockReturnValue(savedEntity);
      rpcPersistentRepository.save.mockResolvedValue(savedEntity);

      await service.sendRpcOnewayRequest(deviceId, persistentRequest, mockJwtPayload);

      expect(rpcPersistentRepository.save).toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should queue via transaction when device is OFFLINE and queue has room', async () => {
      deviceService.getStatusById.mockResolvedValue(DeviceStatusEnum.OFFLINE);
      const savedEntity = { id: 'rpc-1' } as RpcPersistent;
      rpcPersistentRepository.create.mockReturnValue(savedEntity);

      const managerMock = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(2),
        save: jest.fn().mockResolvedValue(savedEntity),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      );

      const result = await service.sendRpcOnewayRequest(deviceId, persistentRequest, mockJwtPayload);

      expect(managerMock.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), [deviceId]);
      expect(managerMock.count).toHaveBeenCalled();
      expect(managerMock.save).toHaveBeenCalled();
      expect(result).toBe('rpc-1');
    });

    it('should throw BadRequestException when queue is full', async () => {
      deviceService.getStatusById.mockResolvedValue(DeviceStatusEnum.OFFLINE);
      rpcPersistentRepository.create.mockReturnValue({ id: 'rpc-1' });

      const managerMock = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(5),
        save: jest.fn(),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      );

      await expect(service.sendRpcOnewayRequest(deviceId, persistentRequest, mockJwtPayload)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.sendRpcOnewayRequest(deviceId, persistentRequest, mockJwtPayload)).rejects.toThrow(
        ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL,
      );
    });
  });

  // =========================================================
  // getRpcPersistentByDeviceId
  // =========================================================
  describe('getRpcPersistentByDeviceId', () => {
    it('should return empty when no items', async () => {
      rpcPersistentRepository.count.mockResolvedValue(0);

      const result = await service.getRpcPersistentByDeviceId(deviceId, 1, 10);

      expect(result.data).toEqual([]);
      expect(result.pagination.totalItem).toBe(0);
      expect(result.pagination.totalPage).toBe(0);
      expect(rpcPersistentRepository.find).not.toHaveBeenCalled();
    });

    it('should return empty when page > totalPage', async () => {
      rpcPersistentRepository.count.mockResolvedValue(5);

      const result = await service.getRpcPersistentByDeviceId(deviceId, 3, 10);

      expect(result.data).toEqual([]);
      expect(result.pagination.canPrev).toBe(true);
      expect(result.pagination.canNext).toBe(false);
    });

    it('should return items and update expired statuses', async () => {
      const past = new Date(Date.now() - 1000);
      rpcPersistentRepository.count.mockResolvedValue(2);
      rpcPersistentRepository.find.mockResolvedValue([
        { id: '1', expiresAt: past, status: RpcPersistentStatusEnum.PROCESSING },
        { id: '2', expiresAt: past, status: RpcPersistentStatusEnum.QUEUED },
      ]);

      const result = await service.getRpcPersistentByDeviceId(deviceId, 1, 10);

      expect(result.data[0].status).toBe(RpcPersistentStatusEnum.FAILED);
      expect(result.data[1].status).toBe(RpcPersistentStatusEnum.EXPIRED);
      expect(result.pagination.totalItem).toBe(2);
      expect(result.pagination.totalPage).toBe(1);
    });

    it('should NOT change status when not expired', async () => {
      const future = new Date(Date.now() + 60_000);
      rpcPersistentRepository.count.mockResolvedValue(1);
      rpcPersistentRepository.find.mockResolvedValue([
        { id: '1', expiresAt: future, status: RpcPersistentStatusEnum.PROCESSING },
      ]);

      const result = await service.getRpcPersistentByDeviceId(deviceId, 1, 10);

      expect(result.data[0].status).toBe(RpcPersistentStatusEnum.PROCESSING);
    });
  });

  // =========================================================
  // getRpcPersistentById
  // =========================================================
  describe('getRpcPersistentById', () => {
    it('should throw NotFoundException when not found', async () => {
      rpcPersistentRepository.findOne.mockResolvedValue(null);

      await expect(service.getRpcPersistentById('missing')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getRpcPersistentById('missing')).rejects.toThrow(
        ExceptionMessages.RPC_PERSISTENT_ID_NOT_AVAILABLE,
      );
    });

    it('should return entity as-is when not expired', async () => {
      const future = new Date(Date.now() + 60_000);
      const entity = {
        id: 'rpc-1',
        expiresAt: future,
        status: RpcPersistentStatusEnum.PROCESSING,
      } as RpcPersistent;
      rpcPersistentRepository.findOne.mockResolvedValue(entity);

      const result = await service.getRpcPersistentById('rpc-1');

      expect(result.status).toBe(RpcPersistentStatusEnum.PROCESSING);
    });

    it('should flip PROCESSING to FAILED when expired', async () => {
      const past = new Date(Date.now() - 1000);
      const entity = {
        id: 'rpc-1',
        expiresAt: past,
        status: RpcPersistentStatusEnum.PROCESSING,
      } as RpcPersistent;
      rpcPersistentRepository.findOne.mockResolvedValue(entity);

      const result = await service.getRpcPersistentById('rpc-1');

      expect(result.status).toBe(RpcPersistentStatusEnum.FAILED);
    });

    it('should flip QUEUED to EXPIRED when expired', async () => {
      const past = new Date(Date.now() - 1000);
      const entity = {
        id: 'rpc-1',
        expiresAt: past,
        status: RpcPersistentStatusEnum.QUEUED,
      } as RpcPersistent;
      rpcPersistentRepository.findOne.mockResolvedValue(entity);

      const result = await service.getRpcPersistentById('rpc-1');

      expect(result.status).toBe(RpcPersistentStatusEnum.EXPIRED);
    });
  });

  // =========================================================
  // deleteRpcPersistent
  // =========================================================
  describe('deleteRpcPersistent', () => {
    it('should return true when deleted', async () => {
      rpcPersistentRepository.delete.mockResolvedValue({ affected: 1 });

      const result = await service.deleteRpcPersistent('rpc-1');

      expect(result).toBe(true);
      expect(rpcPersistentRepository.delete).toHaveBeenCalledWith({ id: 'rpc-1' });
    });

    it('should return false when nothing deleted', async () => {
      rpcPersistentRepository.delete.mockResolvedValue({ affected: 0 });

      const result = await service.deleteRpcPersistent('rpc-1');

      expect(result).toBe(false);
    });
  });
});
