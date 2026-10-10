import { JwtFullData, JwtPayload } from '@/auth/constants/auth.data';
import { DeviceEventService } from '@/device-events/device-event.service';
import { RedisService } from '@/redis/redis.service';
import { PaginationResponse } from '@/shared/dtos/pagination.dto';
import { CommonJobEvent } from '@/shared/events/common-queue.event';
import { isPlainObject } from '@/shared/utils/common.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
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
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { clearTimeout, setTimeout } from 'timers';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { DeviceData, DeviceStatusEnum, DeviceStatusRp, DeviceStatusRq } from './constants/device.data';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';
import { Device } from './entities/device.entity';
import { DeviceStatusEvent } from './events/device-status.event';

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
    private readonly deviceEventService: DeviceEventService,
    private readonly configService: ConfigService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit() {
    this.userMaxDevice = +this.configService.get<number>('NORMAL_USER_MAX_DEVICE', 2);
  }

  async createDevice(payload: CreateDeviceDto, currentUser: JwtPayload): Promise<Device> {
    // if userId in query param and this userId different to current user id
    if (payload.userId && payload.userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, payload.userId);
    }
    const userId = payload.userId || currentUser.id;
    const newDevice = this.deviceRepository.create({
      name: payload.name,
      userId: userId,
      token: randomUUID(),
    });
    const res = await this.dataSource.transaction(async (manager) => {
      if (userId === currentUser.id && currentUser.role === UserRoleEnum.USER) {
        await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('devices:' || $1, 0))`, [userId]);
        const deviceCount = await manager.count(Device, {
          where: { userId: userId },
        });
        if (deviceCount >= this.userMaxDevice) {
          throw new BadRequestException('You have reached the maximum allowed devices for your account.');
        }
      }
      return await manager.save(Device, newDevice);
    });
    if (!res) {
      throw new HttpException('create new device failed', HttpStatus.BAD_REQUEST);
    }
    return res;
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
      throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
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
    const device = await this.validateDeviceOwnership(id, currentUser);
    return device;
  }

  async deleteCache(device: DeviceData): Promise<void> {
    await this.redisService.redisClient.pipeline().del(`dvid:${device.id}`).del(`dvtk:${device.token}`).exec();
  }

  async updateDevice(id: string, payload: UpdateDeviceDto, currentUser: JwtPayload): Promise<DeviceData> {
    if (!payload || !Object.keys(payload).length) {
      throw new BadRequestException('At least one field must be provided to update');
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
    const res = await this.deviceRepository.delete({
      id: id,
    });
    if (res.affected === 0) {
      throw new HttpException('delete device failed', HttpStatus.BAD_REQUEST);
    }
    await this.deleteCache(device);
  }

  async validateAndGetDevice(deviceId: string): Promise<DeviceData> {
    const device = await this.getDeviceCacheById(deviceId);
    device.status = await this.getStatus(device.id, device.token);
    const deviceData: DeviceData = {
      id: device.id,
      name: device.name,
      status: device.status,
      token: device.token,
      userId: device.userId,
    };
    return deviceData;
  }

  async validateDeviceOwnership(deviceId: string, currentUser: JwtPayload | JwtFullData): Promise<DeviceData> {
    const device = await this.validateAndGetDevice(deviceId);
    if (device.userId === currentUser.id || currentUser.role === UserRoleEnum.SUPER_ADMIN) return device;
    if (currentUser.role === UserRoleEnum.USER) {
      throw new ForbiddenException('The user role does not have permission to perform this action for other users.');
    }
    const targetUser = await this.userService.validateAndGetUser(device.userId);
    // Case current User is admin role, who are manager of device owner with user role
    if (targetUser.parentId !== currentUser.id) {
      throw new ForbiddenException('You do not have the authority to perform this action for this userId.');
    }
    return device;
  }

  async cacheDeviceById(id: string): Promise<DeviceData> {
    const device = await this.deviceRepository.findOne({
      where: {
        id,
      },
    });
    if (!device) {
      throw new NotFoundException('device not found');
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
    if (!device) throw new NotFoundException('device token is not available');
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
    if (result && Array.isArray(result)) {
      const data: DeviceData = {
        id: '',
        userId: '',
        name: '',
        status: DeviceStatusEnum.OFFLINE,
        token: '',
      };
      for (let i = 0; i < result.length; i += 2) {
        const key = result[i] as string;
        const value = result[i + 1] as unknown;
        if (key == 'id') {
          data.id = value as string;
        } else if (key === 'userId') {
          data.userId = value as string;
        } else if (key === 'token') {
          data.token = value as string;
        } else if (key === 'name') {
          data.name = value as string;
        } else if (key === 'status') {
          data.status = value as DeviceStatusEnum;
        }
      }
      if (data.id || data.userId || data.token || data.name) return data;
    }
    return this.cacheDeviceByToken(token);
  }

  async getDeviceCacheById(id: string): Promise<DeviceData> {
    const redisKey = `dvid:${id}`;
    const result = await this.redisService.redisClient
      .pipeline()
      .hgetall(redisKey)
      .expire(redisKey, this.deviceCacheTimeout)
      .exec();
    if (
      !result ||
      result.length < 2 ||
      result[0].length < 2 ||
      result[0][0] !== null ||
      !isPlainObject(result[0][1]) ||
      !result[0][1]['id']
    ) {
      return this.cacheDeviceById(id);
    }
    return result[0][1] as DeviceData;
  }

  async getStatusMultiDevices(deviceTokens: string[]): Promise<DeviceStatusRp> {
    const currentRqId = this.rqtatusId;
    this.rqtatusId = (this.rqtatusId % 65535) + 1;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.deviceStatusMap.delete(currentRqId);
        reject(new RequestTimeoutException(`get device status timed out!`));
      }, 300);
      this.deviceStatusMap.set(currentRqId, { resolve, reject, timer });
      this.eventEmitter.emit(
        DeviceStatusEvent.EVENT,
        new DeviceStatusEvent({
          deviceTokens: deviceTokens,
          requestId: currentRqId.toString(),
        }),
      );
    });
    return isPlainObject(result) ? (result as DeviceStatusRp) : {};
  }

  async getStatus(deviceId: string, deviceToken?: string): Promise<DeviceStatusEnum> {
    const currentRqId = this.rqtatusId;
    this.rqtatusId = (this.rqtatusId % 65535) + 1;
    let token: string | undefined = deviceToken;
    if (!token) {
      const device = await this.getDeviceCacheById(deviceId);
      token = device.id;
    }
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.deviceStatusMap.delete(currentRqId);
        reject(new RequestTimeoutException(`get device status timed out!`));
      }, 300);
      this.deviceStatusMap.set(currentRqId, { resolve, reject, timer });
      this.eventEmitter.emit(
        DeviceStatusEvent.EVENT,
        new DeviceStatusEvent({
          deviceTokens: [token],
          requestId: currentRqId.toString(),
        }),
      );
    });
    if (isPlainObject(result) && result[token]) {
      return DeviceStatusEnum.ONLINE;
    }
    return DeviceStatusEnum.OFFLINE;
  }

  handleStatusResponse(requestId: string, strPayload: string): void {
    const statusData = this.deviceStatusMap.get(Number(requestId));
    if (statusData) {
      clearTimeout(statusData.timer);
    }
    try {
      const results = JSON.parse(strPayload) as DeviceStatusRp;
      if (statusData) statusData.resolve(results);
    } catch {
      this.logger.error(`failed when parse device status response: ${strPayload}`);
    }
  }

  async handleStatusJob(deviceInfo: DeviceData): Promise<void> {
    await this.deviceEventService.pushEventStatusEvent(deviceInfo);
  }

  handleDeviceStatusEvent(deviceInfo: DeviceData): void {
    const jobId = `device:status:${deviceInfo.id}`;
    const jobName = 'device:status';
    if (deviceInfo.status === DeviceStatusEnum.OFFLINE) {
      this.eventEmitter.emit(
        CommonJobEvent.EVENT,
        new CommonJobEvent({
          name: jobName,
          data: deviceInfo,
          opts: { jobId, removeOnComplete: true, delay: 30_000 },
          callback: async (queue: Queue) => {
            const existingJob = await queue.getJob(jobId);
            if (existingJob) {
              const status = (existingJob?.data as DeviceData).status;
              if (status === DeviceStatusEnum.OFFLINE) return false; // skip create a new job
            }
            return true;
          },
        }),
      );
    } else {
      this.eventEmitter.emit(
        CommonJobEvent.EVENT,
        new CommonJobEvent({
          name: jobName,
          data: deviceInfo,
          opts: { jobId, removeOnComplete: true },
          callback: async (queue: Queue) => {
            const existingJob = await queue.getJob(jobId);
            if (existingJob) {
              const status = (existingJob?.data as DeviceData).status;
              if (status === DeviceStatusEnum.OFFLINE) await queue.remove(jobId);
              return false;
            }
            return true;
          },
        }),
      );
    }
  }

  async getDeviceOwners(id: string): Promise<string[]> {
    const device = await this.getDeviceCacheById(id);
    let userParentId: string | null = '';
    if (!device.userRole) {
      const user = await this.userService.validateAndGetUser(device.userId);
      device.userParentId = user.parentId;
      device.userRole = user.role;
      const newData = {
        userParentId: user.parentId,
        userRole: user.role,
      };
      userParentId = user.parentId;
      await this.redisService.redisClient.hset(`dvid:${id}`, newData);
    }
    const superAdminId = await this.userService.getSuperAdminId();
    if (device.userParentId === null) {
      if (device.userId === superAdminId) {
        return [superAdminId];
      } else {
        return [device.userId, superAdminId];
      }
    } else {
      if (device.userRole === UserRoleEnum.USER && userParentId) {
        return [device.userId, userParentId, superAdminId];
      } else if (device.userRole === UserRoleEnum.ADMIN) {
        return [device.userId, superAdminId];
      }
    }
    throw new InternalServerErrorException('invalid device owner');
  }
}
