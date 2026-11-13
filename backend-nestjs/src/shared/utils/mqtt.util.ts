import { AttributeData } from '@/attributes/constants/attribute.data';
import { MqttScopeEnum } from '@/mqtt/constants/mqtt.data';
import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MqttPrefixUrl } from '../configs/api-prefix.config';
import { Jsonb } from '../data/common.data';

export class MqttDownstreamTopics {
  static sharedAttributeDownstream(deviceToken: string): string {
    return `${MqttPrefixUrl}/${deviceToken}/attributes/downstream`;
  }

  static clientAttribute(deviceToken: string, requestId: string): string {
    return `${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/client/response/${requestId}`;
  }

  static sharedAttribute(deviceToken: string, requestId: string): string {
    return `${MqttPrefixUrl}/${deviceToken}/${MqttScopeEnum.attributes}/shared/response/${requestId}`;
  }

  static deviceStatus(requestId: string): string {
    return `${MqttPrefixUrl}/status/request/${requestId}`;
  }

  static rpc(deviceToken: string, isTwoway: boolean, rpcId: string): string {
    return `${MqttPrefixUrl}/${deviceToken}/rpc/${isTwoway ? 'twoway' : 'oneway'}/request/${rpcId}`;
  }
}

export class MqttPublish {
  static readonly publishEvent = 'mqtt.publish';
  private static emit(emitter: EventEmitter2, topic: string, data: string): void {
    emitter.emit(MqttPublish.publishEvent, topic, data);
  }

  static updateSharedAttributes(emitter: EventEmitter2, deviceToken: string, data: TelemetryBodyData): void {
    const topic = MqttDownstreamTopics.sharedAttributeDownstream(deviceToken);
    this.emit(emitter, topic, JSON.stringify(data));
  }

  static replyClientAttributes(
    emitter: EventEmitter2,
    deviceToken: string,
    requestId: string,
    data: AttributeData,
  ): void {
    const topic = MqttDownstreamTopics.clientAttribute(deviceToken, requestId);
    this.emit(emitter, topic, JSON.stringify(data));
  }

  static replySharedAttributes(
    emitter: EventEmitter2,
    deviceToken: string,
    requestId: string,
    data: AttributeData,
  ): void {
    const topic = MqttDownstreamTopics.sharedAttribute(deviceToken, requestId);
    this.emit(emitter, topic, JSON.stringify(data));
  }

  static deviceStatus(emitter: EventEmitter2, requestId: string, deviceTokens: string[]): void {
    const topic = MqttDownstreamTopics.deviceStatus(requestId);
    this.emit(emitter, topic, JSON.stringify(deviceTokens));
  }

  static rpc(emitter: EventEmitter2, deviceToken: string, isTwoWay: boolean, rpcId: string, data: Jsonb): void {
    const topic = MqttDownstreamTopics.rpc(deviceToken, isTwoWay, rpcId);
    this.emit(emitter, topic, JSON.stringify(data));
  }
}
