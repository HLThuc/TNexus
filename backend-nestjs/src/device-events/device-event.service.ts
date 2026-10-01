import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { UserService } from '@/users/user.service';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeviceEventStatusEnum, DeviceEventTypeEnum, GetDeviceEvent } from './constants/device-event.data';
import { DeviceEvent } from './entities/device-event.entity';
import { UserDeviceEvent } from './entities/user-device-event.entity';
import { DeviceEventEvent } from './events/device-event.event';

@Injectable()
export class DeviceEventService {
  constructor(
    @InjectRepository(DeviceEvent)
    private readonly deviceEventRepository: Repository<DeviceEvent>,
    @InjectRepository(UserDeviceEvent)
    private readonly userDeviceEventRepository: Repository<UserDeviceEvent>,
    private readonly userService: UserService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async getEventsOfUsers(queryData: GetDeviceEvent, currentUser: JwtPayload): Promise<DeviceEvent[]> {
    if (queryData.userId) await this.userService.validateUserManager(currentUser, queryData.userId);
    const userId = queryData.userId || currentUser.id;
    const lastId = queryData.lastId || '0';
    const limit = queryData.limit || 30;
    const result = await this.deviceEventRepository
      .createQueryBuilder('de')
      .innerJoin('de.userDeviceEvents', 'ude')
      .where('ude.user_id = :userId', { userId })
      .andWhere('ude.is_read = FALSE')
      .andWhere('de.id > :lastId', { lastId })
      .orderBy('de.id', 'ASC')
      .limit(limit)
      .getMany();
    return result;
  }

  async setEventToRead(userId: string, deviceEventId: string): Promise<boolean> {
    const result = await this.userDeviceEventRepository.update(
      {
        userId,
        deviceEventId,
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

  async pushEventStatusEvent(deviceInfo: DeviceData): Promise<void> {
    const isOnline = deviceInfo.status === DeviceStatusEnum.ONLINE;
    const deviceEvent = await this.deviceEventRepository.save({
      deviceId: deviceInfo.id,
      type: isOnline ? DeviceEventTypeEnum.DEVICE_ONLINE : DeviceEventTypeEnum.DEVICE_OFFLINE,
      status: DeviceEventStatusEnum.ACTIVE,
      message: isOnline ? `device ${deviceInfo.name} is now online` : `device ${deviceInfo.name} is offline`,
    });
    const userIds = await this.userService.getManagerIds(deviceInfo.userId);
    const now = new Date();
    const userDeviceEvents: Partial<UserDeviceEvent>[] = userIds.map((userId) =>
      this.userDeviceEventRepository.create({
        userId,
        deviceEventId: deviceEvent.id,
        timestamp: now,
      }),
    );
    await this.userDeviceEventRepository.save(userDeviceEvents);
    this.eventEmitter.emit(DeviceEventEvent.EVENT, new DeviceEventEvent(deviceEvent));
  }
}
