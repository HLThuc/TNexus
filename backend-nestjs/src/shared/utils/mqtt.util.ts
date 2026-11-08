import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MqttPrefixUrl } from '../configs/api-prefix.config';
import { Jsonb } from '../data/common.data';

export class MqttDownstreamTopics {
  static sharedAttribute(deviceToken: string): string {
    return `${MqttPrefixUrl}/${deviceToken}/attributes/downstream`;
  }

  static deviceStatus(requestId: string): string {
    return `${MqttPrefixUrl}/status/request/${requestId}`;
  }

  static rpc(deviceToken: string, isTwoway: boolean, rpcId: string, isPersistent: boolean): string {
    return `${MqttPrefixUrl}/${deviceToken}/rpc/${isTwoway ? 'twoway' : 'oneway'}/request/${rpcId}${isPersistent ? '/persistent' : ''}`;
  }
}

export class MqttPublish {
  static readonly publishEvent = 'mqtt.publish';
  private static emit(emitter: EventEmitter2, topic: string, data: string): void {
    emitter.emit(MqttPublish.publishEvent, topic, data);
  }

  static updateSharedAttributes(emitter: EventEmitter2, deviceToken: string, data: TelemetryBodyData): void {
    const topic = MqttDownstreamTopics.sharedAttribute(deviceToken);
    this.emit(emitter, topic, JSON.stringify(data));
  }

  static deviceStatus(emitter: EventEmitter2, requestId: string, deviceTokens: string[]): void {
    const topic = MqttDownstreamTopics.deviceStatus(requestId);
    this.emit(emitter, topic, JSON.stringify(deviceTokens));
  }

  static rpc(
    emitter: EventEmitter2,
    deviceToken: string,
    isTwoWay: boolean,
    rpcId: string,
    isPersistent: boolean,
    data: Jsonb,
  ): void {
    const topic = MqttDownstreamTopics.rpc(deviceToken, isTwoWay, rpcId, isPersistent);
    this.emit(emitter, topic, JSON.stringify(data));
  }
}
