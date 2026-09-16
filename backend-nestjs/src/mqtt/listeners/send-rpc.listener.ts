import { SendRpcEvent } from '@/rpc/events/send-rpc.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MqttService } from '../mqtt.service';

@Injectable()
export class SendRpcListener {
  constructor(private readonly mqttService: MqttService) {}

  @OnEvent(SendRpcEvent.EVENT)
  async telemetryActionEvent(event: SendRpcEvent) {
    const data = event.data;
    await this.mqttService.publish(data.topic, JSON.stringify(data.data));
  }
}
