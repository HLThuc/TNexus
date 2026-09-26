import { DeviceStatusEvent } from '@/devices/events/device-status.event';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttService } from '../mqtt.service';

@Injectable()
export class DeviceStatusListener {
  constructor(private readonly mqttService: MqttService) {}

  @OnEvent(DeviceStatusEvent.EVENT)
  async telemetryActionEvent(event: DeviceStatusEvent) {
    const data = event.data;
    const topic = `${MqttPrefixUrl}/status/request/${data.requestId}`;
    await this.mqttService.publish(topic, JSON.stringify(data.deviceTokens));
  }
}
