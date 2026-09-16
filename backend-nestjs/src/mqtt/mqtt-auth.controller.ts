import { DeviceService } from '@/devices/device.service';
import { MqttPrefixUrl } from '@/shared/data/common.constant';
import {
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
import { ApiExcludeController } from '@nestjs/swagger';
import { MqttDeviceAction, mqttScopeEnum, type MqttAclPayload, type MqttAuthPayload } from './constants/mqtt.data';

@ApiExcludeController()
@Controller('api/v1/auth/mqtt')
export class MqttAuthController implements OnModuleInit {
  private readonly logger = new Logger(MqttAuthController.name);
  private adminUsername: string = 'username';
  private adminPassword: string = 'password';
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
  ) {}

  onModuleInit() {
    this.adminUsername = this.configService.getOrThrow<string>('MQTT_BACKEND_USERNAME');
    this.adminPassword = this.configService.getOrThrow<string>('MQTT_BACKEND_PASSWORD');
  }

  /**
   * 1. Authentication: Verify the client upon connecting to the broker.
   */
  @Post('user')
  @HttpCode(HttpStatus.OK)
  async authenticateUser(@Body() body: MqttAuthPayload) {
    const { clientid: _, username, password } = body;
    if (username === this.adminUsername && password === this.adminPassword) {
      return { result: 'ok' };
    }
    const deviceId = await this.deviceService.getIdFromToken(username);
    if (!deviceId) {
      throw new UnauthorizedException('invalid Device Token');
    }
  }

  /**
   * 2. Authorization: Check permissions when a client performs Pub/Sub on a topic.
   */
  @Post('acl')
  @HttpCode(HttpStatus.OK)
  async authorizeAcl(@Body() body: MqttAclPayload) {
    const { acc, clientid: _, topic, username } = body;
    if (username === this.adminUsername) return { result: 'ok' };
    const splitedTopic = topic.split('/', 3);
    if (splitedTopic.length < 3) {
      throw new UnauthorizedException('Forbidden Topic');
    }
    const deviceToken = splitedTopic[2];
    const deviceId = await this.deviceService.getIdFromToken(deviceToken);
    if (!deviceId) {
      throw new UnauthorizedException('Forbidden Topic');
    }
    if (
      topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${mqttScopeEnum.telemetry}`) &&
      acc === MqttDeviceAction.WRITE
    ) {
      return { result: 'ok' };
    }
    if (
      topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${mqttScopeEnum.attributes}`) &&
      (acc === MqttDeviceAction.READ || acc === MqttDeviceAction.SUBSCRIBE)
    ) {
      return { result: 'ok' };
    }
    if (
      topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${mqttScopeEnum.rpc}/request`) &&
      (acc === MqttDeviceAction.READ || acc === MqttDeviceAction.SUBSCRIBE)
    ) {
      return { result: 'ok' };
    }
    if (
      topic.startsWith(`${MqttPrefixUrl}/${deviceToken}/${mqttScopeEnum.rpc}/response`) &&
      acc === MqttDeviceAction.WRITE
    ) {
      return { result: 'ok' };
    }
    throw new UnauthorizedException('Forbidden Topic');
  }
}
