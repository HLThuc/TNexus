import { AttributeService } from '@/attributes/attribute.service';
import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceService } from '@/devices/device.service';
import { RateLimitExtraKey, RateLimitThreshold, RateLimitWindowsSec } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RpcService } from '@/rpc/rpc.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isEnumGuard, isPlainObject } from '@/shared/utils/common.util';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, MqttClient } from 'mqtt';
import { MqttScopeEnum } from './constants/mqtt.data';
import { isUUID } from 'class-validator';

@Injectable()
export class MqttService implements OnModuleInit {
  private logger = new Logger(MqttService.name);
  private client?: MqttClient;
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly telemetryService: TelemetryService,
    private readonly rpcService: RpcService,
    private readonly rateLimitService: RateLimitService,
    private readonly attributeService: AttributeService,
  ) {}

  onModuleInit() {
    const mqttUrl = `mqtt://mosquitto:1883`;
    this.client = connect(mqttUrl, {
      clean: true,
      connectTimeout: 4000,
      username: this.configService.getOrThrow<string>('MQTT_BACKEND_USERNAME'),
      password: this.configService.getOrThrow<string>('MQTT_BACKEND_PASSWORD'),
      reconnectPeriod: 1000,
    });

    this.client.on('connect', () => {
      this.logger.log('Connected to CloudMQTT');
      const topics: string[] = [
        `$share/telemetry-group/${MqttPrefixUrl}/+/${MqttScopeEnum.telemetry}`, // save telemetry
        `$share/attribute-group/${MqttPrefixUrl}/+/${MqttScopeEnum.attributes}`, // save attribute
        `${MqttPrefixUrl}/+/${MqttScopeEnum.rpc}/twoway/response/+`, // rpc twoway response
        `${MqttPrefixUrl}/status/response/+`, //device status response
      ];
      topics.forEach((topic) => {
        this.client?.subscribe(topic, { qos: 1 }, (err) => {
          if (err) {
            this.logger.error(`Failed to subscribe to Wildcard Topic ${topic}`, err);
          } else {
            this.logger.log(`Subscribed to wildcard topic: ${topic}`);
          }
        });
      });
    });

    this.client.on('error', (err) => {
      this.logger.log(`Error in connecting to CloudMQTT: ${err}`);
    });

    this.client.on('message', (topic: string, payload: Buffer) => {
      this.handleIncomingMessage(topic, payload).catch((err) =>
        this.logger.error(`error occurred handle incomming mqtt message: ${err}`),
      );
    });
  }

  async publish(topic: string, payload: string): Promise<void> {
    await this.client?.publishAsync(topic, payload);
  }

  async handleIncomingMessage(topic: string, payload: Buffer): Promise<void> {
    try {
      const splitedTopic = topic.split('/');
      const messageStr: string = payload.toString();
      if (splitedTopic.length < 4) {
        this.logger.error(`invalid topic: ${topic}, ${messageStr}`);
        return;
      }
      if (splitedTopic[2] === 'status' && splitedTopic.length > 4) {
        this.deviceService.handleStatusResponse(splitedTopic[4], messageStr);
        return;
      }
      const token = splitedTopic[2];
      if (!isUUID(token)) {
        this.logger.error(`device token is not uuid type: ${token}`);
        return;
      }
      const device = await this.deviceService.getDeviceCacheByToken(token);
      if (!device) {
        return;
      }
      const scope = splitedTopic[3];
      if (!isEnumGuard(scope, MqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
        return;
      }
      if (scope === MqttScopeEnum.telemetry) {
        // share group
        const message: unknown = JSON.parse(messageStr);
        if (!isPlainObject(message)) return;
        const isAllowed = await this.rateLimitService.isAllowed(
          `device:${device.id}:${RateLimitExtraKey.SET_TELEMETRY}`,
          RateLimitThreshold.SET_TELEMETRY,
          RateLimitWindowsSec.SET_TELEMETRY,
        );
        if (!isAllowed) return;
        await this.telemetryService.saveData(device.id, {
          data: message,
        });
      } else if (scope === MqttScopeEnum.attributes) {
        const message: unknown = JSON.parse(messageStr);
        if (!isPlainObject(message)) return;
        const isAllowed = await this.rateLimitService.isAllowed(
          `device:${device.id}:${RateLimitExtraKey.SET_ATTRIBUTES}`,
          RateLimitThreshold.SET_ATTRIBUTES,
          RateLimitWindowsSec.SET_ATTRIBUTES,
        );
        if (!isAllowed) return;
        await this.attributeService.saveAttribute(device.id, AttributeScopeEnum.CLIENT, { data: message });
      } else if (scope === MqttScopeEnum.rpc && splitedTopic.length === 7) {
        const rpcId = splitedTopic[6];
        return this.rpcService.handleResponse(rpcId, messageStr);
      }
    } catch (error) {
      this.logger.error(`Error parsing MQTT message from topic ${topic}:`, error);
    }
  }
}
