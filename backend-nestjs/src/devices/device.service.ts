import { JwtFullData, JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { PaginationResponse } from '@/shared/dto/pagination.dto';
import { isPlainObject, validateInstance } from '@/shared/utils/common.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleInit,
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
export class DeviceService implements OnModuleInit {
  private logger = new Logger(DeviceService.name);
  private userMaxDevice = 2;
  private deviceStatusMap = new Map<number, DeviceStatusRq>();
  private rqtatusId: number = 0;
  private readonly deviceCacheTimeout = 300; //second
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
  ) {}

  onModuleInit() {
    this.userMaxDevice = +this.configService.get<number>('NORMAL_USER_MAX_DEVICE', 2);
  }

  async createDevice(payload: CreateDeviceData, currentUser: JwtPayload): Promise<DeviceData> {
    // if userId in query param and this userId different to current user id
    if (payload.userId && payload.userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, payload.userId);
    }
    const userId = payload.userId || currentUser.id;
    const newDevice = this.deviceRepository.create({
      name: payload.name,
      userId: userId,
    });
    const res = await this.dataSource.transaction(async (manager) => {
      if (userId === currentUser.id && currentUser.role === UserRoleEnum.USER) {
        await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('devices:' || $1, 0))`, [userId]);
        const deviceCount = await manager.count(Device, {
          where: { userId: userId },
        });
        if (deviceCount >= this.userMaxDevice) {
          throw new BadRequestException(ExceptionMessages.MAX_DEVICES_REACHED);
        }
      }
      return await manager.save(Device, newDevice);
    });
    if (!res) {
      throw new BadRequestException(ExceptionMessages.CREATE_DEVICE_FAILED);
    }
    const { id, name, status, token } = res;
    return { id, name, status, token, userId };
  }

  async getDeviceFromUserId(
    userId: string | undefined,
    currentUser: JwtPayload,
    page: number,
    limit: number,
  ): Promise<{
    data: DeviceData[];
    pagination: PaginationResponse;
  }> {
    if (userId && currentUser.id !== userId) {
      await this.userService.validateUserManager(currentUser, userId);
    }
    userId = userId || currentUser.id;
    // if superadmin wanna retrieve their own devices then findAll
    const findAll = currentUser.role === UserRoleEnum.SUPER_ADMIN && userId === currentUser.id;
    const total = findAll
      ? await this.deviceRepository.count()
      : await this.deviceRepository
          .createQueryBuilder('device')
          .innerJoin('device.user', 'user')
          .where('user.id = :userId', { userId })
          .orWhere('user.parent_id = :userId', { userId })
          .getCount();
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
    if (offset >= total) {
      throw new BadRequestException(
        ExceptionMessages.PAGE_OUT_OF_RANGE.replace('{page}', String(page)).replace('{totalPage}', String(totalPage)),
      );
    }
    const devices = findAll
      ? await this.deviceRepository
          .createQueryBuilder('d')
          .select(['d.id', 'd.userId', 'd.name', 'd.token', 'd.status'])
          .take(limit)
          .skip(offset)
          .orderBy('d.id', 'ASC')
          .getMany()
      : await this.deviceRepository
          .createQueryBuilder('d')
          .select(['d.id', 'd.userId', 'd.name', 'd.token', 'd.status'])
          .innerJoin('d.user', 'user')
          .where('user.id = :userId', { userId })
          .orWhere('user.parent_id = :userId', { userId })
          .take(limit)
          .skip(offset)
          .orderBy('d.id', 'ASC')
          .getMany();
    const deviceStatus = await this.getStatusMultiDevices(devices.map((dv) => dv.token));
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
    if (currentUser.role === UserRoleEnum.USER && device.userId !== currentUser.id) {
      throw new ForbiddenException(ExceptionMessages.ROLE_NO_PERMISSION_FOR_OTHERS);
    }
    if (currentUser.role === UserRoleEnum.ADMIN && device.user.parentId !== currentUser.id) {
      throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
    }
    device.status = await this.getStatusByToken(device.token);
    return device;
  }

  async deleteCache(device: DeviceData): Promise<void> {
    await this.redisService.redisClient.pipeline().del(`dvid:${device.id}`).del(`dvtk:${device.token}`).exec();
  }

  async updateDevice(id: string, payload: UpdateDeviceDto, currentUser: JwtPayload): Promise<DeviceData> {
    if (!payload || !Object.keys(payload).length) {
      throw new BadRequestException(ExceptionMessages.UPDATE_FIELDS_REQUIRED);
    }
    const device = await this.validateDeviceOwnership(id, currentUser);
    device.name = payload.name || device.name;
    device.userId = payload.userId || device.userId;
    await this.deviceRepository.save(device);
    await this.deleteCache(device);
    return device;
  }

  async deleteDevice(currentUser: JwtPayload, id: string): Promise<void> {
    const device = await this.validateDeviceOwnership(id, currentUser);
    const res = await this.deviceRepository.softDelete({
      id: id,
    });
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.DELETE_DEVICE_FAILED);
    }
    await this.deleteCache(device);
  }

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
   * validate Effective owner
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
   * check direct ownership
   */
  async isDeviceOwner(deviceId: string, currentUser: JwtPayload): Promise<boolean> {
    const redisHkey = `dvowner:${currentUser.id}`;
    const cachedDevices = await this.redisService.hgetallEx(redisHkey, 3600);
    if (!Object.keys(cachedDevices).length) {
      const devices = await this.deviceRepository
        .createQueryBuilder('d')
        .select('d.id')
        .where('d.userId = :userId', { userId: currentUser.id })
        .getMany();
      const record: Record<string, string> = {};
      devices.forEach((d) => (record[d.id] = 't'));
      await this.redisService.redisClient
        .pipeline()
        .hset(redisHkey, record)
        .hexpire(redisHkey, 3600, 'FIELDS', devices.length, ...Object.keys(record))
        .exec();
      if (record[deviceId]) return true;
      return false;
    }
    if (cachedDevices[deviceId]) return true;
    return false;
  }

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
    const hkey = `dvid:${id}`;
    const token2idKey = `dvtk:${device.token}`;
    await this.redisService.redisClient
      .pipeline()
      .hset(hkey, deviceData)
      .expire(hkey, this.deviceCacheTimeout)
      .setex(token2idKey, this.deviceCacheTimeout, hkey)
      .exec();
    return deviceData;
  }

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
    const hkey = `dvid:${device.id}`;
    const token2idKey = `dvtk:${token}`;
    await this.redisService.redisClient
      .pipeline()
      .hset(hkey, deviceData)
      .expire(hkey, this.deviceCacheTimeout)
      .setex(token2idKey, this.deviceCacheTimeout, hkey)
      .exec();
    return deviceData;
  }

  async getDeviceCacheByToken(token: string): Promise<DeviceData> {
    const redisKey = `dvtk:${token}`;
    const result = await this.redisService.redisClient.eval(
      this.luaGetdeviceByToken,
      1,
      redisKey,
      this.deviceCacheTimeout.toString(),
    );
    const validKeys = {
      id: true,
      userId: true,
      token: true,
      name: true,
      status: true,
    };
    if (result && Array.isArray(result)) {
      const data: Record<string, unknown> = {};
      for (let i = 0; i < result.length - 1; i += 2) {
        const key: unknown = result[i];
        const value: unknown = result[i + 1];
        if (typeof key !== 'string') continue;
        if (validKeys[key]) data[key] = value;
      }
      return validateInstance(DeviceDataDto, data);
    }
    return this.cacheDeviceByToken(token);
  }

  async getDeviceCacheById(id: string): Promise<DeviceData> {
    const redisKey = `dvid:${id}`;
    const result = await this.redisService.hgetallEx(redisKey, this.deviceCacheTimeout);
    if (!result || !Object.keys(result).length) {
      return this.cacheDeviceById(id);
    }
    return validateInstance(DeviceDataDto, result);
  }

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

  async getStatusById(deviceId: string): Promise<DeviceStatusEnum> {
    const device = await this.getDeviceCacheById(deviceId);
    return await this.getStatusByToken(device.token);
  }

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
      await this.redisService.redisClient.hset(`dvid:${id}`, newData);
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
