import { RedisService } from '@/redis/redis.service';
import { RedisWebsocketData, WsChannels } from '@/worker/websockets/constants/websocket.data';

export async function publishWebsocketMessage(
  redisService: RedisService,
  channel: WsChannels,
  message: RedisWebsocketData,
): Promise<void> {
  await redisService.publish(channel, JSON.stringify(message));
}

export async function deleteWeboskcetTopic(redisService: RedisService, topic: string): Promise<void> {
  await redisService.publish('DELETE-TOPIC', topic);
}
