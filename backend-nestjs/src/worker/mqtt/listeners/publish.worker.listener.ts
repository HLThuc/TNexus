import { MqttPublish } from '@/shared/utils/mqtt.util';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttWorkerService } from '../mqtt.worker.service';

@Injectable()
export class publishMqttWorkerListener {
  constructor(private readonly mqttWorkerService: MqttWorkerService) {}

  @OnEvent(MqttPublish.publishEvent)
  async publish(topic: string, data: string): Promise<void> {
    await this.mqttWorkerService.publish(topic, data);
  }
}
