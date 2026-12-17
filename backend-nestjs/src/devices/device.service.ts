import { JwtFullData, JwtPayload } from '@/auth/constants/auth.data';
import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { PaginationResponse } from '@/shared/dto/pagination.dto';
import { isPlainObject, validateInstance } from '@/shared/utils/common.util';
import { LocalCacheKey } from '@/shared/utils/local-cache-key.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  RequestTimeoutException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { clearTimeout, setTimeout } from 'timers';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import {
  CreateDeviceData,
  DeviceData,
  DeviceStatusEnum,
  DeviceStatusRp,
  DeviceStatusRq,
} from './constants/device.data';
import { DeviceDataDto, UpdateDeviceDto } from './dto/device.dto';
import { Device } from './entities/device.entity';

@Injectable()
export class DeviceService implements OnApplicationBootstrap, OnApplicationShutdown {
  private logger = new Logger(DeviceService.name);
  private userMaxDevice = 2;
  private deviceStatusMap = new Map<number, DeviceStatusRq>();
  private rqtatusId: number = 0;
  private readonly deviceCacheTimeout = 300; //second
  private readonly subScriptions: RedisSubscription[] = [];
  /**
   * Lua script to retrieve device data by token from Redis.
   * This script fetches the hash key using the token and retrieves all fields of the device data.
   * It also updates TTL for both keys if a valid TTL is provided.
   */
  private readonly luaGetdeviceByToken = `
    local hashKey = redis.call('GET', KEYS[1])
    if not hashKey then
      return nil
    end
    
    local deviceData = redis.call('HGETALL', hashKey)
    
    if #deviceData == 0 then
      return nil
    end

    local ttlSeconds = tonumber(ARGV[1])
    if ttlSeconds and ttlSeconds > 0 then
      redis.call('EXPIRE', KEYS[1], ttlSeconds)
      redis.call('EXPIRE', hashKey, ttlSeconds)
    end

    return deviceData
  `;

  constructor(
    @InjectRepository(Device)
    private readonly deviceRepository: Repository<Device>,
    private readonly userService: UserService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
    private readonly configService: ConfigService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER)
    private readonly cache: Cache,
  ) {}

  async onApplicationBootstrap() {
    this.userMaxDevice = +this.configService.get<number>('NORMAL_USER_MAX_DEVICE', 2);
    this.redisService.redisClient.defineCommand('getDeviceByToken', { lua: this.luaGetdeviceByToken, numberOfKeys: 1 });
    this.subScriptions.push(
      await this.redisService.subscribe(RedisChannel.DEVICE_UPDATE_DEL, async (_cn, message) => {
        try {
          const parsedData = JSON.parse(message) as { id: string; token: string };
          if (parsedData.id) {
            await this.cache.del(LocalCacheKey.cacheDeviceById(parsedData.id));
          }
          if (parsedData.token) {
            await this.cache.del(LocalCacheKey.cacheDeviceByToken(parsedData.token));
          }
        } catch (err) {
          this.logger.error(`parse redis msg json err: ${err}`);
        }
      }),
    );
    this.subScriptions.push(
      await this.redisService.subscribe(RedisChannel.DEVICE_CHANGE_OWNER, async (_cn, message) => {
        try {
          const parsedData: unknown = JSON.parse(message);
          if (
            !Array.isArray(parsedData) ||
            !parsedData.every((i) => typeof i === 'string') ||
            parsedData.length !== 2
          ) {
            return;
          }
          await this.cache.del(LocalCacheKey.deviceOwner(parsedData[0]));
          await this.cache.del(LocalCacheKey.deviceOwner(parsedData[1]));
        } catch (err) {
          this.logger.error(`parse redis msg json err: ${err}`);
        }
      }),
    );
  }

  async onApplicationShutdown() {
    for (const sub of this.subScriptions) {
      await sub.unsubscribe();
    }
  }

  /**
   * Creates a new device for the user.
   * Validates ownership and checks if max devices limit is reached for normal users.
   */
  async createDevice(payload: CreateDeviceData, currentUser: JwtPayload): Promise<DeviceData> {
    // If userId in payload exists and differs from current user id,
    // validate that the current user can manage that user
    if (payload.userId && payload.userId !== currentUser.id) {
      await this.userService.validateManagerAndGet(currentUser, payload.userId);
    }
    const userId = payload.userId || currentUser.id;
    const newDevice = this.deviceRepository.create({
      name: payload.name,
      userId: userId,
    });
    const res = await this.dataSource.transaction(async (manager) => {
      if (userId === currentUser.id && currentUser.role === UserRoleEnum.USER) {
        // Acquire advisory lock to prevent race conditions during device count check
        await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('devices:' || $1, 0))`, [userId]);
        const deviceCount = await manager.count(Device, {
          where: { userId: userId },
        });
        if (deviceCount >= this.userMaxDevice) {
          throw new BadRequestException(ExceptionMessages.MAX_DEVICES_REACHED);
        }
      }
      const savedDevice = await manager.save(Device, newDevice);
      return await manager.findOne(Device, { where: { id: savedDevice.id } });
    });
    if (!res) {
      throw new BadRequestException(ExceptionMessages.CREATE_DEVICE_FAILED);
    }
    const { id, name, status, token } = res;
    return { id, name, status, token, userId };
  }

  /**
   * Retrieves devices for a given user ID with pagination.
   * Handles permissions and checks if the current user can access the specified user's devices.
   * Also fetches device statuses to determine online/offline state.
   */
  async getDeviceFromUserId(
    userId: string | undefined,
    currentUser: JwtPayload,
    page: number,
    limit: number,
  ): Promise<{
    data: DeviceData[];
    pagination: PaginationResponse;
  }> {
    // Validate if the user has permission to access devices of another user
    let queryingUserRole = currentUser.role;
    if (userId && currentUser.id !== userId) {
      const validatingUser = await this.userService.validateManagerAndGet(currentUser, userId);
      queryingUserRole = validatingUser.role;
    }
    userId = userId || currentUser.id;

    // Count total devices based on query type
    const query = this.deviceRepository.createQueryBuilder('d');
    if (queryingUserRole === UserRoleEnum.ADMIN) {
      query.innerJoin('d.user', 'u').where('u.id = :userId', { userId }).orWhere('u.parentId = :userId', { userId });
    } else if (queryingUserRole == UserRoleEnum.USER) {
      query.where('d.userId = :userId', { userId });
    }
    const total = await query.getCount();

    // Calculate pagination info
    const totalPage = Math.ceil(total / limit);

    if (!total || page > totalPage) {
      return {
        data: [],
        pagination: {
          page: page,
          limit: limit,
          totalPage: 0,
          totalItem: 0,
          canNext: false,
          canPrev: false,
        },
      };
    }
    const offset = (page - 1) * limit;
    // Validate that the requested page is within range
    if (offset >= total) {
      throw new BadRequestException(
        ExceptionMessages.PAGE_OUT_OF_RANGE.replace('{page}', String(page)).replace('{totalPage}', String(totalPage)),
      );
    }

    const devices = await query
      .select(['d.id', 'd.userId', 'd.name', 'd.token', 'd.status'])
      .take(limit)
      .skip(offset)
      .orderBy('d.id', 'ASC')
      .getMany();

    // Fetch statuses for all devices
    const deviceStatus = await this.getStatusMultiDevices(devices.map((dv) => dv.token));

    // Update each device's status based on fetched data
    devices.forEach((dv) => (dv.status = deviceStatus[dv.token] ? DeviceStatusEnum.ONLINE : DeviceStatusEnum.OFFLINE));
    return {
      data: devices,
      pagination: {
        page: page,
        limit: limit,
        totalPage: totalPage,
        totalItem: total,
        canNext: page < totalPage,
        canPrev: page > 1,
      },
    };
  }

  /**
   * Retrieves a device by its ID, ensuring proper ownership validation.
   * Also fetches the current status of the device from external service.
   */
  async getDeviceById(id: string, currentUser: JwtPayload): Promise<DeviceData> {
    const device = await this.deviceRepository
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.user', 'u')
      .select([
        'd.id',
        'd.userId',
        'd.name',
        'd.token',
        'd.status',
        'u.id',
        'u.email',
        'u.name',
        'u.role',
        'u.status',
        'u.parentId',
        'u.createdAt',
      ])
      .where({ id })
      .getOne();
    if (!device || !device.user) throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    if (device.userId !== currentUser.id) {
      // Validate ownership for USER role
      if (currentUser.role === UserRoleEnum.USER) {
        throw new ForbiddenException(ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS);
      }
      // Validate ownership for ADMIN role
      if (currentUser.role === UserRoleEnum.ADMIN && device.user.parentId !== currentUser.id) {
        throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
      }
    }
    // Fetch and update the status of the device
    device.status = await this.getStatusByToken(device.token);
    return device;
  }

  /**
   * Deletes cached data for a given device from Redis.
   */
  async deleteCache(device: DeviceData): Promise<void> {
    await this.redisService.redisClient
      .pipeline()
      .del(RedisKey.cacheDeviceById(device.id))
      .del(RedisKey.cacheDeviceByToken(device.token))
      .exec();
  }

  /**
   * Updates the properties of an existing device, ensuring ownership validation.
   * Also clears cache after update to reflect changes.
   */
  async updateDevice(id: string, payload: UpdateDeviceDto, currentUser: JwtPayload): Promise<DeviceData> {
    if (!payload || !Object.keys(payload).length) {
      throw new BadRequestException(ExceptionMessages.UPDATE_FIELDS_REQUIRED);
    }
    const device = await this.validateDeviceOwnership(id, currentUser);
    if (payload.userId) {
      await this.userService.validateManagerAndGet(currentUser, payload.userId);
    }
    const newName = payload.name || device.name;
    const newUserId = payload.userId || device.userId;
    if (newName === device.name && newUserId === device.userId) return device;
    // Apply updates to the device
    await this.deviceRepository.update(
      { id: device.id },
      { ...(payload.name && { name: newName }), ...(payload.userId && { userId: newUserId }) },
    );
    // Clear cache after update
    await this.deleteCache(device);
    if (payload.userId && payload.userId !== device.userId) {
      try {
        await this.redisService.redisClient
          .pipeline()
          .del(RedisKey.deviceOwner(payload.userId))
          .del(RedisKey.deviceOwner(device.userId))
          .exec();
      } catch (err) {
        this.logger.error(`redis pipeline err: ${err}`);
      }
      await this.redisService.publish(
        RedisChannel.DEVICE_CHANGE_OWNER,
        JSON.stringify([payload.userId, device.userId]),
      );
    }
    await this.redisService.publish(RedisChannel.DEVICE_UPDATE_DEL, JSON.stringify({ id, token: device.token }));
    device.name = payload.name || device.name;
    device.userId = payload.userId || device.userId;
    return device;
  }

  /**
   * Deletes a device by ID, ensuring ownership validation.
   * Also clears associated cached data from Redis.
   */
  async deleteDevice(currentUser: JwtPayload, id: string): Promise<void> {
    const device = await this.validateDeviceOwnership(id, currentUser);
    // Soft-delete the device
    const res = await this.deviceRepository.softDelete({
      id: id,
    });
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.DELETE_DEVICE_FAILED);
    }
    // Clear cache after deletion
    await this.deleteCache(device);
    await this.redisService.publish(RedisChannel.DEVICE_UPDATE_DEL, JSON.stringify({ id, token: device.token }));
  }

  /**
   * Retrieves device data from Redis cache or database by ID.
   * If not found in cache, fetches it from DB and caches the result.
   */
  async validateAndGetDevice(deviceId: string): Promise<DeviceData> {
    const device = await this.getDeviceCacheById(deviceId);
    const deviceData: DeviceData = {
      id: device.id,
      name: device.name,
      status: device.status,
      token: device.token,
      userId: device.userId,
    };
    return deviceData;
  }

  /**
   * Validates ownership of a device based on current user role and permissions.
   * Ensures the user can access or manage the specified device.
   */
  async validateDeviceOwnership(deviceId: string, currentUser: JwtPayload | JwtFullData): Promise<DeviceData> {
    const device = await this.validateAndGetDevice(deviceId);
    if (device.userId === currentUser.id || currentUser.role === UserRoleEnum.SUPER_ADMIN) return device;
    if (currentUser.role === UserRoleEnum.USER) {
      throw new ForbiddenException(ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS);
    }
    const targetUser = await this.userService.validateAndGetUser(device.userId);
    // Case current User is admin role, who are manager of device owner with user role
    if (targetUser.parentId !== currentUser.id) {
      throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
    }
    return device;
  }

  /**
   * Guard helper: checks that the device ID is directly managed by the current user
   * (role pre-validation). Managed device IDs are cached in Redis to save DB round-trips.
   */
  async isDeviceOwner(deviceId: string, currentUser: JwtPayload): Promise<boolean> {
    const localCacheDevices = await this.cache.get<string[]>(LocalCacheKey.deviceOwner(currentUser.id));
    if (localCacheDevices) return localCacheDevices.includes(deviceId);
    const redisHkey = RedisKey.deviceOwner(currentUser.id);
    const cachedDevices = await this.redisService.redisClient.getex(redisHkey, 'EX', 3600);
    let deviceIds: string[] = [];
    if (!cachedDevices) {
      const devices = await this.deviceRepository
        .createQueryBuilder('d')
        .select('d.id')
        .where('d.userId = :userId', { userId: currentUser.id })
        .getMany();
      deviceIds = devices.map((d) => d.id);
      await this.redisService.set(redisHkey, deviceIds, 3600);
    } else {
      try {
        const parsed: unknown = JSON.parse(cachedDevices);
        if (Array.isArray(parsed) && parsed.every((i) => typeof i === 'string')) {
          deviceIds = parsed;
        } else {
          throw new InternalServerErrorException(`device ids error: ${cachedDevices}`);
        }
      } catch (err) {
        this.logger.error(`unable to parse device owner: ${err}`);
        return true; // pre falidate fail, use detail validate
      }
    }
    await this.cache.set(LocalCacheKey.deviceOwner(currentUser.id), deviceIds);
    return deviceIds.includes(deviceId);
  }

  /**
   * Caches device data in Redis for fast retrieval.
   * Stores both by ID and token to allow lookups from either key.
   */
  async cacheDeviceById(id: string): Promise<DeviceData> {
    const device = await this.deviceRepository.findOne({
      where: {
        id,
      },
    });
    if (!device) {
      throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    }
    const deviceData: DeviceData = {
      id: device.id,
      userId: device.userId,
      name: device.name,
      status: device.status,
      token: device.token,
    };
    const hkey = RedisKey.cacheDeviceById(id);
    const token2idKey = RedisKey.cacheDeviceByToken(device.token);
    await this.redisService.redisClient
      .pipeline()
      .hset(hkey, deviceData)
      .expire(hkey, this.deviceCacheTimeout)
      .setex(token2idKey, this.deviceCacheTimeout, hkey)
      .exec();
    return deviceData;
  }

  /**
   * Caches device data in Redis using the token as key.
   * This allows for fast retrieval of device information by its unique token.
   */
  async cacheDeviceByToken(token: string): Promise<DeviceData> {
    const device = await this.deviceRepository.findOne({
      where: {
        token,
      },
    });
    if (!device) throw new NotFoundException(ExceptionMessages.DEVICE_TOKEN_NOT_AVAILABLE);
    const deviceData: DeviceData = {
      id: device.id,
      token: device.token,
      userId: device.userId,
      name: device.name,
      status: device.status,
    };
    const hkey = RedisKey.cacheDeviceById(device.id);
    const token2idKey = RedisKey.cacheDeviceByToken(device.token);
    await this.redisService.redisClient
      .pipeline()
      .hset(hkey, deviceData)
      .expire(hkey, this.deviceCacheTimeout)
      .setex(token2idKey, this.deviceCacheTimeout, hkey)
      .exec();
    return deviceData;
  }

  /**
   * Retrieves a device from Redis cache using its token.
   * If not found in cache, fetches it from DB and caches the result.
   */
  async getDeviceCacheByToken(token: string): Promise<DeviceData> {
    const cachedDv = await this.cache.get<DeviceData>(LocalCacheKey.cacheDeviceByToken(token));
    if (cachedDv) return cachedDv;
    const redisKey = RedisKey.cacheDeviceByToken(token);
    const result = await this.redisService.redisClient.getDeviceByToken(redisKey, this.deviceCacheTimeout.toString());
    const validKeys = {
      id: true,
      userId: true,
      token: true,
      name: true,
      status: true,
    };
    let deviceData: DeviceData | null = null;
    if (result && Array.isArray(result)) {
      const data: Record<string, unknown> = {};
      for (let i = 0; i < result.length - 1; i += 2) {
        const key: unknown = result[i];
        const value: unknown = result[i + 1];
        if (typeof key !== 'string') continue;
        if (validKeys[key]) data[key] = value;
      }
      deviceData = validateInstance(DeviceDataDto, data);
    }
    // If cache miss, fallback to DB and cache the result
    deviceData = await this.cacheDeviceByToken(token);
    await this.cache.set(LocalCacheKey.cacheDeviceByToken(token), deviceData, 60_000);
    return deviceData;
  }

  /**
   * Retrieves a device from Redis cache using its ID.
   * If not found in cache, fetches it from DB and caches the result.
   */
  async getDeviceCacheById(id: string): Promise<DeviceData> {
    const localCache = await this.cache.get<DeviceData>(LocalCacheKey.cacheDeviceById(id));
    if (localCache) return localCache;
    const redisKey = RedisKey.cacheDeviceById(id);
    const result = await this.redisService.hgetallEx(redisKey, this.deviceCacheTimeout);
    let dvData: DeviceData | null = null;
    if (!result || !Object.keys(result).length) {
      dvData = await this.cacheDeviceById(id);
    } else {
      dvData = validateInstance(DeviceDataDto, result);
    }
    await this.cache.set(LocalCacheKey.cacheDeviceById(id), dvData, 60_000);
    return dvData;
  }

  /**
   * Fetches the status of multiple devices using MQTT.
   * Uses a request ID to track and resolve promises for each device token.
   */
  async getStatusMultiDevices(deviceTokens: string[]): Promise<DeviceStatusRp> {
    const currentRqId = this.rqtatusId;
    this.rqtatusId = (this.rqtatusId % 65535) + 1;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.deviceStatusMap.delete(currentRqId);
        reject(new RequestTimeoutException(`get device status timed out!`));
      }, 3000);
      this.deviceStatusMap.set(currentRqId, { resolve, reject, timer });
      MqttPublish.deviceStatus(this.eventEmitter, currentRqId.toString(), deviceTokens);
    });
    return isPlainObject(result) ? result : {};
  }

  /**
   * Fetches the status of a single device using MQTT.
   * Uses a request ID to track and resolve promises for the device token.
   */
  async getStatusByToken(token: string): Promise<DeviceStatusEnum> {
    const currentRqId = this.rqtatusId;
    this.rqtatusId = (this.rqtatusId % 65535) + 1;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.deviceStatusMap.delete(currentRqId);
        reject(new RequestTimeoutException(`get device status timed out!`));
      }, 3000);
      this.deviceStatusMap.set(currentRqId, { resolve, reject, timer });
      MqttPublish.deviceStatus(this.eventEmitter, currentRqId.toString(), [token]);
    });
    if (isPlainObject(result) && result[token]) {
      return DeviceStatusEnum.ONLINE;
    }
    return DeviceStatusEnum.OFFLINE;
  }

  /**
   * Fetches the status of a device by its ID.
   * First retrieves the device from cache, then fetches its status using token.
   */
  async getStatusById(deviceId: string): Promise<DeviceStatusEnum> {
    const device = await this.getDeviceCacheById(deviceId);
    return await this.getStatusByToken(device.token);
  }

  /**
   * Handles the response from MQTT for device status requests.
   * Parses the payload and resolves or rejects the corresponding promise based on request ID.
   */
  handleStatusResponse(requestId: string, strPayload: string): void {
    const statusData = this.deviceStatusMap.get(Number(requestId));
    if (statusData) {
      clearTimeout(statusData.timer);
      try {
        const results: unknown = JSON.parse(strPayload);
        if (!isPlainObject(results)) throw new InternalServerErrorException(ExceptionMessages.INVALID_DATA_TYPE_SHORT);
        if (statusData) statusData.resolve(results);
      } catch {
        this.logger.error(`failed when parse device status response: ${strPayload}`);
      }
    }
  }

  /**
   * Retrieves the list of owners for a given device ID.
   * Fetches user data from cache or DB and determines ownership hierarchy.
   */
  async getDeviceOwners(id: string): Promise<string[]> {
    const device = await this.getDeviceCacheById(id);
    if (!device.userRole) {
      const user = await this.userService.validateAndGetUser(device.userId);
      device.userParentId = user.parentId;
      device.userRole = user.role;
      const newData = {
        userParentId: user.parentId,
        userRole: user.role,
      };
      await this.redisService.redisClient.hset(RedisKey.cacheDeviceById(id), newData);
    }
    const superAdminId = await this.userService.getSuperAdminId();
    if (!device.userParentId) {
      if (device.userId === superAdminId) {
        return [superAdminId];
      } else {
        return [device.userId, superAdminId];
      }
    } else {
      if (device.userRole === UserRoleEnum.USER && device.userParentId) {
        return [device.userId, device.userParentId, superAdminId];
      } else if (device.userRole === UserRoleEnum.ADMIN) {
        return [device.userId, superAdminId];
      }
    }
    throw new InternalServerErrorException(ExceptionMessages.INVALID_DEVICE_OWNER);
  }
}
