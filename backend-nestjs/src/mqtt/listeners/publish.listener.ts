import { MqttPublish } from '@/shared/utils/mqtt.util';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttService } from '../mqtt.service';

@Injectable()
export class PublishMqttListener {
  constructor(private readonly mqttService: MqttService) {}

  @OnEvent(MqttPublish.publishEvent)
  async publish(topic: string, data: string): Promise<void> {
    await this.mqttService.publish(topic, data);
  }
}
