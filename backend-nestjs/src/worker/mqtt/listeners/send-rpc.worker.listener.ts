import { SendRpcEvent } from '@/rpc/events/send-rpc.event';
import { MqttWorkerService } from '@/worker/mqtt/mqtt.worker.service';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class SendRpcWorkerListener {
  constructor(private readonly mqttWorkerService: MqttWorkerService) {}

  @OnEvent(SendRpcEvent.EVENT)
  async telemetryActionEvent(event: SendRpcEvent) {
    const data = event.data;
    await this.mqttWorkerService.publish(data.topic, JSON.stringify(data.data));
  }
}
