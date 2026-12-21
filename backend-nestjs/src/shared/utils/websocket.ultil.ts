import { RedisService } from '@/redis/redis.service';
import { RedisWebsocketData, WebsocketPayload, WsChannels } from '@/worker/websockets/constants/websocket.data';

export async function publishWebsocketMessage(
  redisService: RedisService,
  channel: WsChannels,
  payload: WebsocketPayload,
): Promise<void> {
  let message = '';
  const inst = payload.payload;
  if ('detail' in inst) {
    // EVENT
    message = JSON.stringify({
      event: `EVENT:${inst.type}`,
      data: {
        message: inst.message,
        detail: inst.detail,
      },
      timestamp: inst.timestamp,
    });
  } else {
    message = JSON.stringify({
      event: `${inst.scope}:${inst.action}`,
      deviceId: inst.deviceId,
      data: inst.data,
      timestamp: inst.timestamp,
    });
  }
  const objMsg: RedisWebsocketData = {
    topics: payload.topics,
    payload: message,
  };
  await redisService.publish(channel, JSON.stringify(objMsg));
}

export async function deleteWeboskcetTopic(redisService: RedisService, topic: string): Promise<void> {
  await redisService.publish('DELETE-TOPIC', topic);
}
