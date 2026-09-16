import { SharedAttributeUpdateEvent } from '@/attributes/events/shared-attribute-update.event';
import { MqttPrefixUrl } from '@/shared/data/common.constant';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttService } from '../mqtt.service';

@Injectable()
export class PublishMqttListener {
  constructor(private readonly mqttService: MqttService) {}

  @OnEvent(SharedAttributeUpdateEvent.EVENT)
  async telemetryActionEvent(event: SharedAttributeUpdateEvent) {
    const topic = `${MqttPrefixUrl}/${event.data.deviceToken}/attributes`;
    await this.mqttService.publish(topic, JSON.stringify(event.data.data));
  }
}
