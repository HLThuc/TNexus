import { RedisService } from '@/redis/redis.service';
import { WsChannels } from '@/worker/websockets/constants/websocket.data';
import { RedisWebsocketDto } from '@/worker/websockets/constants/websocket.dto';

export async function publishWebsocketMessage(
  redisService: RedisService,
  channel: WsChannels,
  message: RedisWebsocketDto,
): Promise<void> {
  await redisService.publish(channel, JSON.stringify(message));
}

export async function deleteWeboskcetTopic(redisService: RedisService, topic: string): Promise<void> {
  await redisService.publish('DELETE-TOPIC', topic);
}
