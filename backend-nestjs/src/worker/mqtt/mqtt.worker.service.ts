import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { appConfig } from '@/config/config';
import { DeviceService } from '@/devices/device.service';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisService } from '@/redis/redis.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isEnumGuard, validateInstance } from '@/shared/utils/common.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { RpcPersistentUtil } from '@/shared/utils/rpc.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { isUUID } from 'class-validator';
import { connect, MqttClient } from 'mqtt';
import { AttributeWorkerService } from '../attributes/attribute.worker.service';
import { RpcWorkerService } from '../rpc/rpc.worker.service';
import { MqttGetAttributeDto } from './dto/mqtt.dto';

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

  /**
   * Initialize MQTT connection and subscribe to relevant topics
   */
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

      // Subscribe to topics for different MQTT scopes
      const topics: string[] = [
        `${MqttPrefixUrl}/status/response/+`, // Device status responses
        `${MqttPrefixUrl}/+/${MqttScopeEnum.rpc}/twoway/response/+`, // RPC two-way responses
        `${MqttPrefixUrl}/+/${MqttScopeEnum.attributes}/+/request/+`, // Attribute requests (client/shared)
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

    // Handle incoming MQTT messages
    this.client.on('message', (topic: string, payload: Buffer) => {
      this.handleIncomingMessage(topic, payload).catch((err) =>
        this.logger.error(`error occurred handle incomming mqtt message: ${err}`),
      );
    });
  }

  /**
   * Publish a message to an MQTT topic
   */
  async publish(topic: string, payload: string): Promise<void> {
    await this.client?.publishAsync(topic, payload);
  }

  /**
   * Handle incoming MQTT messages based on topic structure and scope
   * Topic format: v1/device/{deviceToken}/{scope}/{subScope?}/{action?}/{id?}
   */
  async handleIncomingMessage(topic: string, payload: Buffer): Promise<void> {
    try {
      const splitedTopic = topic.split('/');
      const messageStr: string = payload.toString();

      // Validate minimum topic length
      if (splitedTopic.length < 4) {
        this.logger.error(`invalid topic: ${topic}, ${messageStr}`);
        return;
      }

      // Handle device status responses
      if (splitedTopic[2] === 'status' && splitedTopic.length > 4) {
        this.deviceService.handleStatusResponse(splitedTopic[4], messageStr);
        return;
      }

      // Extract scope from topic
      const scope = splitedTopic[3];
      if (!isEnumGuard(scope, MqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
        return;
      }

      // Validate device token is UUID
      const token = splitedTopic[2];
      if (!isUUID(token)) {
        this.logger.error(`device token is not uuid type: ${token}`);
        return;
      }

      // Get device from cache
      const device = await this.deviceService.getDeviceCacheByToken(token);
      if (!device) {
        return;
      }

      // Handle RPC persistent responses
      if (scope === MqttScopeEnum.rpc && splitedTopic.length > 6) {
        const rpcId = splitedTopic[6];

        // Validate RPC ID is UUID
        if (!isUUID(rpcId)) {
          this.logger.error(`rpc id is not uuid type: ${rpcId}`);
          return;
        }

        // Check if RPC is persistent
        const isPersistent = await RpcPersistentUtil.isRpcPersistent(this.redisService, rpcId);
        if (!isPersistent) return;

        // Apply rate limiting for RPC responses
        const isAllowed = await this.rateLimitService.isAllowed(`mqtt:rpcp:${device.id}`, 10, 3);
        if (!isAllowed) return;

        // Process persistent RPC response
        return await this.rpcWorkerService.handlePersistentResponse(device, rpcId, messageStr);
      }

      // Handle attribute requests
      else if (scope === MqttScopeEnum.attributes && splitedTopic.length > 6) {
        const attScope = splitedTopic[4]; // client or shared
        const attRqId = splitedTopic[6]; // request ID
        let rateLimit = appConfig.rateLimit.default.device.limit;
        let windowSec = appConfig.rateLimit.default.device.windowSec;
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeGet]?.device;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        // Apply rate limiting for attribute requests
        const isAllowed = await this.rateLimitService.isAllowed(
          RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.GET_ATTRIBUTES),
          rateLimit,
          windowSec,
        );

        if (!isAllowed) return;

        // Parse and validate the request payload
        const payload = validateInstance(MqttGetAttributeDto, JSON.parse(messageStr));

        // Handle client attributes
        if (attScope === 'client') {
          const data = await this.attributeWorkerService.getAttributeDataWithFilter(
            device.id,
            AttributeScopeEnum.CLIENT,
            payload.keys,
          );

          MqttPublish.replyClientAttributes(this.eventEmitter, device.token, attRqId, data);
        }
        // Handle shared attributes
        else if (attScope === 'shared') {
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
