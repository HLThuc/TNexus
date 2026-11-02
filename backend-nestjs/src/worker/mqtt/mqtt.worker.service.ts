import { DeviceService } from '@/devices/device.service';
import { mqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isEnumGuard } from '@/shared/utils/common.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, MqttClient } from 'mqtt';
import { RpcWorkerService } from '../rpc/rpc.worker.service';

@Injectable()
export class MqttWorkerService implements OnModuleInit {
  private logger = new Logger(MqttWorkerService.name);
  private client?: MqttClient;
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly rpcWorkerService: RpcWorkerService,
    private readonly rateLimitService: RateLimitService,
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
        `${MqttPrefixUrl}/+/${mqttScopeEnum.rpc}/+/response/+/persistent`,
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
      if (!isEnumGuard(scope, mqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
        return;
      }
      const device = await this.deviceService.getDeviceCacheByToken(splitedTopic[2]);
      if (!device) {
        return;
      }
      const message: unknown = JSON.parse(messageStr);
      if (scope === mqttScopeEnum.rpc && splitedTopic.length > 6) {
        if (splitedTopic[4] === 'oneway') return;
        const rpcId = splitedTopic[6];
        if (splitedTopic.length > 7 && splitedTopic[7] === 'persistent') {
          // share group
          const isAllowed = await this.rateLimitService.isAllowed(`mqtt:rpcp:${device.id}`, 6, 2);
          if (!isAllowed) return;
          return await this.rpcWorkerService.handlePersistentResponse(device, rpcId, message);
        }
      }
    } catch (error) {
      this.logger.error(`Error parsing MQTT message from topic ${topic}:`, error);
    }
  }
}
