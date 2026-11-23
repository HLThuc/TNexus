import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceService } from '@/devices/device.service';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { RateLimitExtraKey, RateLimitThreshold, RateLimitWindowsSec } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisService } from '@/redis/redis.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isEnumGuard, validateInstance } from '@/shared/utils/common.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RpcPersistentUtil } from '@/shared/utils/rpc.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { connect, MqttClient } from 'mqtt';
import { AttributeWorkerService } from '../attributes/attribute.worker.service';
import { RpcWorkerService } from '../rpc/rpc.worker.service';
import { MqttGetAttributeDto } from './dto/mqtt.dto';
import { isUUID } from 'class-validator';

@Injectable()
export class MqttWorkerService implements OnModuleInit {
  private logger = new Logger(MqttWorkerService.name);
  private client?: MqttClient;
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly rpcWorkerService: RpcWorkerService,
    private readonly rateLimitService: RateLimitService,
    private readonly attributeWorkerService: AttributeWorkerService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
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
        `${MqttPrefixUrl}/status/response/+`,
        `${MqttPrefixUrl}/+/${MqttScopeEnum.rpc}/twoway/response/+`, // rpc twoway response
        `${MqttPrefixUrl}/+/${MqttScopeEnum.attributes}/+/request/+`, // get attributes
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
      const scope = splitedTopic[3];
      if (!isEnumGuard(scope, MqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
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
      if (scope === MqttScopeEnum.rpc && splitedTopic.length > 6) {
        const rpcId = splitedTopic[6];
        if (!isUUID(rpcId)) {
          this.logger.error(`rpc id is not uuid type: ${rpcId}`);
          return;
        }
        const isPersistent = await RpcPersistentUtil.isRpcPersistent(this.redisService, rpcId);
        if (!isPersistent) return;
        const isAllowed = await this.rateLimitService.isAllowed(`mqtt:rpcp:${device.id}`, 10, 3);
        if (!isAllowed) return;
        return await this.rpcWorkerService.handlePersistentResponse(device, rpcId, messageStr);
      } else if (scope === MqttScopeEnum.attributes && splitedTopic.length > 6) {
        const attScope = splitedTopic[4];
        const attRqId = splitedTopic[6];
        const isAllowed = await this.rateLimitService.isAllowed(
          `device:${device.id}:${RateLimitExtraKey.GET_ATTRIBUTES}`,
          RateLimitThreshold.GET_ATTRIBUTES,
          RateLimitWindowsSec.GET_ATTRIBUTES,
        );
        if (!isAllowed) return;
        const payload = validateInstance(MqttGetAttributeDto, JSON.parse(messageStr));
        if (attScope === 'client') {
          const data = await this.attributeWorkerService.getAttributeDataWithFilter(
            device.id,
            AttributeScopeEnum.CLIENT,
            payload.keys,
          );
          MqttPublish.replyClientAttributes(this.eventEmitter, device.token, attRqId, data);
        } else if (attScope === 'shared') {
          const data = await this.attributeWorkerService.getAttributeDataWithFilter(
            device.id,
            AttributeScopeEnum.SHARED,
            payload.keys,
          );
          MqttPublish.replySharedAttributes(this.eventEmitter, device.token, attRqId, data);
        }
      }
    } catch (error) {
      this.logger.error(`Error parsing MQTT message from topic ${topic}:`, error);
    }
  }
}
