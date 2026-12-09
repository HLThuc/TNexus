export const MqttDeviceAction = {
  /**
   * @description Read/Subscribe: client wanna listen messages from topic
   */
  READ: 1,

  /**
   * @description Write / Publish: client wanna publish message to topic
   */
  WRITE: 2,

  /**
   * @description Read/Subscribe: client wanna both permission
   */
  READ_WRITE: 3,

  SUBSCRIBE: 4,
} as const;

export type MqttDeviceAction = (typeof MqttDeviceAction)[keyof typeof MqttDeviceAction];

export enum MqttScopeEnum {
  telemetry = 'telemetry',
  attributes = 'attributes',
  rpc = 'rpc',
}
