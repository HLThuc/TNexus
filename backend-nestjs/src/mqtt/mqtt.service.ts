import { AttributeService } from '@/attributes/attribute.service';
import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { appConfig } from '@/config/config';
import { DeviceService } from '@/devices/device.service';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RpcService } from '@/rpc/rpc.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isEnumGuard, isPlainObject } from '@/shared/utils/common.util';
import { RateLimitKeyUtil } from '@/shared/utils/rate-limit-key.util';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { connect, MqttClient } from 'mqtt';
import { MqttScopeEnum } from './constants/mqtt.data';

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

    /**
     * Handle incoming MQTT messages
     */
    this.client.on('message', (topic: string, payload: Buffer) => {
      this.handleIncomingMessage(topic, payload).catch((err) =>
        this.logger.error(`error occurred handle incomming mqtt message: ${err}`),
      );
    });
  }

  /**
   * Publish a message to the MQTT broker
   */
  async publish(topic: string, payload: string): Promise<void> {
    await this.client?.publishAsync(topic, payload);
  }

  /**
   * Handle incoming MQTT messages based on topic structure and scope
   * @param topic - The MQTT topic of the incoming message
   * @param payload - The raw buffer payload from the message
   */
  async handleIncomingMessage(topic: string, payload: Buffer): Promise<void> {
    try {
      const splitedTopic = topic.split('/');
      const messageStr: string = payload.toString();
      if (splitedTopic.length < 4) {
        this.logger.error(`invalid topic: ${topic}, ${messageStr}`);
        return;
      }

      // Handle device status response messages
      if (splitedTopic[2] === 'status' && splitedTopic.length > 4) {
        this.deviceService.handleStatusResponse(splitedTopic[4], messageStr);
        return;
      }

      const token = splitedTopic[2];
      if (!isUUID(token)) {
        this.logger.error(`device token is not uuid type: ${token}`);
        return;
      }

      // Get device by token from cache
      const device = await this.deviceService.getDeviceCacheByToken(token);
      if (!device) {
        this.logger.error(`device not found, topic: ${topic}`);
        return;
      }

      const scope = splitedTopic[3];
      if (!isEnumGuard(scope, MqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
        return;
      }
      let rateLimit = appConfig.rateLimit.default.device.limit;
      let windowSec = appConfig.rateLimit.default.device.windowSec;
      // Handle telemetry data
      if (scope === MqttScopeEnum.telemetry) {
        // share group
        const message: unknown = JSON.parse(messageStr);
        if (!isPlainObject(message)) return;
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.TelemetrySave]?.device;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        // Check rate limiting for telemetry
        const isAllowed = await this.rateLimitService.isAllowed(
          RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.SET_TELEMETRY),
          rateLimit,
          windowSec,
        );
        if (!isAllowed) return;

        // Save telemetry data
        await this.telemetryService.saveData(device.id, {
          data: message,
        });
      }
      // Handle attribute data
      else if (scope === MqttScopeEnum.attributes) {
        const message: unknown = JSON.parse(messageStr);
        if (!isPlainObject(message)) return;
        const configRateLimit = appConfig.rateLimit.entries[RateLimitKey.AttributeSet]?.device;
        if (configRateLimit) {
          rateLimit = configRateLimit.limit;
          windowSec = configRateLimit.windowSec;
        }
        // Check rate limiting for attributes
        const isAllowed = await this.rateLimitService.isAllowed(
          RateLimitKeyUtil.byDevice(device.id, RateLimitExtraKey.SET_ATTRIBUTES),
          rateLimit,
          windowSec,
        );
        if (!isAllowed) return;

        // Save attribute data
        await this.attributeService.saveAttribute(device.id, AttributeScopeEnum.CLIENT, { data: message });
      }
      // Handle RPC responses
      else if (scope === MqttScopeEnum.rpc && splitedTopic.length === 7) {
        const rpcId = splitedTopic[6];
        return this.rpcService.handleResponse(rpcId, messageStr);
      }
    } catch (error) {
      this.logger.error(`Error parsing MQTT message from topic ${topic}:`, error);
    }
  }
}
