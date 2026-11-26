import { DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { ApiV1Prefix, MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import {
    BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  OnModuleInit,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiExcludeController } from '@nestjs/swagger';
import type { MqttClientStatusData } from '../../mqtt/constants/mqtt.data';
import {
  MqttDeviceAction,
  MqttScopeEnum,
  type MqttAclPayload,
  type MqttAuthPayload,
} from '../../mqtt/constants/mqtt.data';
import { DeviceWorkerService } from '../devices/device.worker.service';
import { CommonJobEvent } from '../queue/events/common-queue.event';
import { isUUID } from 'class-validator';

@ApiExcludeController()
@Controller(`${ApiV1Prefix}/mqtt`)
export class MqttWorkerController implements OnModuleInit {
  private readonly logger = new Logger(MqttWorkerController.name);
  private adminUsername: string = 'username';
  private adminPassword: string = 'password';
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly deviceWorkerService: DeviceWorkerService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  onModuleInit() {
    this.adminUsername = this.configService.getOrThrow<string>('MQTT_BACKEND_USERNAME');
    this.adminPassword = this.configService.getOrThrow<string>('MQTT_BACKEND_PASSWORD');
  }

  /**
   * 1. Authentication: Verify the client upon connecting to the broker.
   */
  @Post('auth/user')
  @HttpCode(HttpStatus.OK)
  async authenticateUser(@Body() body: MqttAuthPayload) {
    const { username, password, clientid } = body;
    if (username === this.adminUsername && password === this.adminPassword) {
      return { result: 'ok' };
    }
    if (username !== clientid) {
      throw new UnauthorizedException(ExceptionMessages.USERNAME_MUST_MATCH_CLIENTID);
    }
    if (!isUUID(username)) {
      throw new BadRequestException(ExceptionMessages.INVALID_USERNAME)
    }
    const device = await this.deviceService.getDeviceCacheByToken(username);
    if (!device) {
      throw new UnauthorizedException(ExceptionMessages.INVALID_DEVICE_TOKEN);
    }
    this.eventEmitter.emit(
      CommonJobEvent.EVENT,
      new CommonJobEvent({
        name: 'rpc:persistent',
        data: { deviceId: device.id },
        opts: { delay: 350, removeOnComplete: true },
      }),
    );
  }

  /**
   * 2. Authorization: Check permissions when a client performs Pub/Sub on a topic.
   */
  @Post('auth/acl')
  @HttpCode(HttpStatus.OK)
  async authorizeAcl(@Body() body: MqttAclPayload) {
    const { acc, topic, username, clientid } = body;
    if (username === this.adminUsername) return { result: 'ok' };
    if (username !== clientid) {
      throw new UnauthorizedException(ExceptionMessages.USERNAME_MUST_MATCH_CLIENTID);
    }
    if (!isUUID(username)) {
      throw new BadRequestException(ExceptionMessages.INVALID_USERNAME)
    }
    const splitedTopic = topic.split('/', 3);
    if (splitedTopic.length < 3) {
      throw new UnauthorizedException(ExceptionMessages.FORBIDDEN_TOPIC);
    }
    const deviceToken = splitedTopic[2];
    const device = await this.deviceService.getDeviceCacheByToken(deviceToken);
    if (!device || deviceToken !== clientid) {
      throw new UnauthorizedException(ExceptionMessages.FORBIDDEN_TOPIC);
    }
    if (
      (topic === `${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.telemetry}` ||
        topic === `${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}`) &&
      acc === MqttDeviceAction.WRITE
    ) {
      return { result: 'ok' };
    }
    if (
      topic === `${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/downstream` &&
      (acc === MqttDeviceAction.READ || acc === MqttDeviceAction.SUBSCRIBE)
    ) {
      return { result: 'ok' };
    }
    if (
      (topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.rpc}/oneway/request`) ||
        topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.rpc}/twoway/request`)) &&
      (acc === MqttDeviceAction.READ || acc === MqttDeviceAction.SUBSCRIBE)
    ) {
      return { result: 'ok' };
    }
    if (
      (topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.rpc}/oneway/response`) ||
        topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.rpc}/twoway/response`)) &&
      acc === MqttDeviceAction.WRITE
    ) {
      return { result: 'ok' };
    }
    if (
      (topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/client/request`) ||
        topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/shared/request`)) &&
      acc === MqttDeviceAction.WRITE
    ) {
      return { result: 'ok' };
    }
    if (
      (topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/client/response`) ||
        topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/shared/response`)) &&
      (acc === MqttDeviceAction.READ || acc === MqttDeviceAction.SUBSCRIBE)
    ) {
      return { result: 'ok' };
    }
    throw new UnauthorizedException(ExceptionMessages.FORBIDDEN_TOPIC);
  }

  @Post('devices/offline')
  @HttpCode(HttpStatus.OK)
  async deviceOfflineNotify(@Body() body: MqttClientStatusData) {
    if (!isUUID(body.clientid)) return;
    const device = await this.deviceService.getDeviceCacheByToken(body.clientid);
    if (device) {
      device.status = DeviceStatusEnum.OFFLINE;
      this.deviceWorkerService
        .handleDeviceStatusEvent(device)
        .catch((err) => this.logger.error(`hand device status offline error: ${err}`));
    }
  }

  @Post('devices/online')
  @HttpCode(HttpStatus.OK)
  async deviceOnlineNotify(@Body() body: MqttClientStatusData) {
    if (!isUUID(body.clientid)) return;
    const device = await this.deviceService.getDeviceCacheByToken(body.clientid);
    if (!device) return;
    device.status = DeviceStatusEnum.ONLINE;
    this.deviceWorkerService
      .handleDeviceStatusEvent(device)
      .catch((err) => this.logger.error(`hand device status online error: ${err}`));
  }
}
