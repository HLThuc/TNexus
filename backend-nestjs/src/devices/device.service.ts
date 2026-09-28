import { JwtFullData, JwtPayload } from '@/auth/constants/auth.data';
import { DeviceEventService } from '@/device-events/device-event.service';
import { RedisService } from '@/redis/redis.service';
import { PaginationResponse } from '@/shared/dtos/pagination.dto';
import { isPlainObject } from '@/shared/utils/common.util';
import { UserRoleEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  RequestTimeoutException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { clearTimeout, setTimeout } from 'timers';
import { Repository } from 'typeorm';
import { DeviceStatusEnum, DeviceStatusRp, DeviceStatusRq } from './constants/device.data';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';
import { Device } from './entities/device.entity';
import { DeviceStatusEvent } from './events/device-status.event';

@Injectable()
export class DeviceService {
  private logger = new Logger(DeviceService.name);
  private deviceStatusMap = new Map<number, DeviceStatusRq>();
  private rqtatusId: number = 0;
  constructor(
    @InjectRepository(Device)
    private readonly deviceRepository: Repository<Device>,
    private readonly userService: UserService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
    private readonly deviceEventService: DeviceEventService,
  ) {}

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
    const res = await this.deviceRepository.save(newDevice);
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
    data: Device[];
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
      ? await this.deviceRepository.find({
          take: limit,
          skip: offset,
          order: { id: 'ASC' },
        })
      : await this.deviceRepository
          .createQueryBuilder('device')
          .innerJoin('device.user', 'user')
          .where('user.id = :userId', { userId })
          .orWhere('user.parent_id = :userId', { userId })
          .take(limit)
          .skip(offset)
          .orderBy('device.id', 'ASC')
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

  async getDeviceById(id: string, currentUser: JwtPayload): Promise<Device> {
    const device = await this.validateDeviceOwnership(id, currentUser);
    return device;
  }

  async updateDevice(id: string, payload: UpdateDeviceDto, currentUser: JwtPayload): Promise<Device> {
    if (!payload || !Object.keys(payload).length) {
      throw new BadRequestException('At least one field must be provided to update');
    }
    const device = await this.validateDeviceOwnership(id, currentUser);
    device.name = payload.name || device.name;
    device.userId = payload.userId || device.userId;
    return await this.deviceRepository.save(device);
  }

  async deleteDevice(currentUser: JwtPayload, id: string): Promise<void> {
    await this.validateDeviceOwnership(id, currentUser);
    const res = await this.deviceRepository.delete({
      id: id,
    });
    if (res.affected === 0) {
      throw new HttpException('delete device failed', HttpStatus.BAD_REQUEST);
    }
  }

  async validateAndGetDevice(deviceId: string): Promise<Device> {
    const device = await this.deviceRepository.findOne({
      where: {
        id: deviceId,
      },
    });
    if (!device) {
      throw new NotFoundException('device not found');
    }
    device.status = await this.getStatus(device.id, device.token);
    return device;
  }

  async validateDeviceOwnership(deviceId: string, currentUser: JwtPayload | JwtFullData): Promise<Device> {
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

  async getIdFromToken(token: string): Promise<string | null> {
    const token2IdKey = `dv-id-${token}`;
    const deviceIdCached = await this.redisService.get(token2IdKey);
    if (deviceIdCached) return deviceIdCached;
    const deviceIdDb = await this.deviceRepository
      .createQueryBuilder('d')
      .select('d.id', 'id')
      .where('d.token = :token', { token })
      .getRawOne<{ id: string }>();
    if (deviceIdDb) {
      await this.redisService.set(token2IdKey, deviceIdDb.id, 300);
      return deviceIdDb.id;
    }
    return null;
  }

  async getTokenCached(deviceId: string): Promise<string> {
    const redisKey = `dv-token-${deviceId}`;
    const cachedToken = await this.redisService.get(redisKey);
    if (!cachedToken) {
      const device = await this.validateAndGetDevice(deviceId);
      await this.redisService.set(redisKey, device.token, 300);
      return device.token;
    }
    return cachedToken;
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
      token = await this.getTokenCached(deviceId);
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

  async handleDeviceStatusEvent(deviceId: string, isOnline: boolean) {
    await this.deviceEventService.pushEventStatusEvent(deviceId, isOnline);
  }
}
