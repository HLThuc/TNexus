import { JwtPayload } from '@/auth/constants/auth.data';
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
    const result = await this.deviceEventRepository
      .createQueryBuilder('de')
      .innerJoin('de.device', 'dv')
      .leftJoin('dv.user', 'usr')
      .where('usr.id = :userId OR usr.parent_id = :userId', { userId })
      .getMany();
    return result;
  }

  async pushEventStatusEvent(deviceId: string, isOnline: boolean): Promise<void> {
    const deviceEvent = await this.deviceEventRepository.save({
      deviceId,
      type: isOnline ? DeviceEventTypeEnum.DEVICE_ONLINE : DeviceEventTypeEnum.DEVICE_OFFLINE,
      status: DeviceEventStatusEnum.ACTIVE,
      message: isOnline ? `device ${deviceId} is now online` : `device ${deviceId} is offline`,
    });
    this.eventEmitter.emit(DeviceEventEvent.EVENT, new DeviceEventEvent(deviceEvent));
  }
}
