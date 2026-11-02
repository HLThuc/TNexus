import { DeviceStatusEvent } from '@/devices/events/device-status.event';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttWorkerService } from '../mqtt.worker.service';

@Injectable()
export class DeviceStatusWorkerListener {
  constructor(private readonly mqttWorkerService: MqttWorkerService) {}

  @OnEvent(DeviceStatusEvent.EVENT)
  async telemetryActionEvent(event: DeviceStatusEvent) {
    const data = event.data;
    const topic = `${MqttPrefixUrl}/status/request/${data.requestId}`;
    await this.mqttWorkerService.publish(topic, JSON.stringify(data.deviceTokens));
  }
}
