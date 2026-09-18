import { AttributeService } from '@/attributes/attribute.service';
import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceService } from '@/devices/device.service';
import { RpcService } from '@/rpc/rpc.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isPlainObject } from '@/shared/utils/is-plain-object.util';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, MqttClient } from 'mqtt';
import { mqttScopeEnum } from './constants/mqtt.data';

@Injectable()
export class MqttService implements OnModuleInit {
  private logger = new Logger(MqttService.name);
  private client?: MqttClient;
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly attributeService: AttributeService,
    private readonly telemetryService: TelemetryService,
    private readonly rpcService: RpcService,
  ) {}

  onModuleInit() {
    const mqttUrl = `mqtt://mosquitto:1883`;
    const clientId = 'backendAdmin';
    this.client = connect(mqttUrl, {
      clientId,
      clean: true,
      connectTimeout: 4000,
      username: this.configService.getOrThrow<string>('MQTT_BACKEND_USERNAME'),
      password: this.configService.getOrThrow<string>('MQTT_BACKEND_PASSWORD'),
      reconnectPeriod: 1000,
    });

    this.client.on('connect', () => {
      this.logger.log('Connected to CloudMQTT');
      this.client?.subscribe(`${MqttPrefixUrl}/#`, { qos: 1 }, (err) => {
        if (err) {
          this.logger.error(`Failed to subscribe to Wildcard Topic ${MqttPrefixUrl}/#`, err);
        } else {
          this.logger.log(`Subscribed to wildcard topic: ${MqttPrefixUrl}/#`);
        }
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
      if (splitedTopic.length < 4) {
        this.logger.error(`invalid topic: ${topic}`);
        return;
      }
      const deviceId = await this.deviceService.getIdFromToken(splitedTopic[2]);
      if (!deviceId) {
        return;
      }
      const scope = splitedTopic[3];
      if (!(scope in mqttScopeEnum)) {
        this.logger.error(`invalid scope: ${scope}`);
        return;
      }
      const messageStr: string = payload.toString();
      const message = JSON.parse(messageStr) as unknown;
      const scopeEnum = scope as mqttScopeEnum;
      const isTelemetryData = isPlainObject(message);
      if (isTelemetryData && scopeEnum === mqttScopeEnum.attributes) {
        await this.attributeService.saveAttribute({
          deviceId,
          scope: AttributeScopeEnum.CLIENT,
          data: message,
        });
      } else if (isTelemetryData && scopeEnum === mqttScopeEnum.telemetry) {
        await this.telemetryService.saveData({
          deviceId,
          data: message,
        });
      } else if (scopeEnum === mqttScopeEnum.rpc && splitedTopic.length >= 5 && splitedTopic[4] === 'response') {
        this.rpcService.handleResponse(Number(splitedTopic[5]), message);
      }
    } catch (error) {
      this.logger.error(`Error parsing MQTT message from topic ${topic}:`, error);
    }
  }
}
