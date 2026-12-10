export type RedisPubSubOnMsgCb = (channel: string, message: string) => unknown;
export interface RedisSubscription {
  channel: string;
  unsubscribe: () => Promise<void>;
}
