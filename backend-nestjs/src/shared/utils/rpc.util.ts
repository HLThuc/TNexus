import { RedisService } from '@/redis/redis.service';

export class RpcPersistentUtil {
  private static readonly rpcRedisKey = 'rpc-persis';

  /**
   * using hgetdel
   */
  static async isRpcPersistent(redisService: RedisService, rpcId: string): Promise<boolean> {
    const val = await redisService.hgetdel(RpcPersistentUtil.rpcRedisKey, rpcId);
    return val ? true : false;
  }

  static async saveRpcPersistentId(redisService: RedisService, rpcId: string, ttlSec: number): Promise<void> {
    await redisService.hsetex(RpcPersistentUtil.rpcRedisKey, rpcId, 1, ttlSec);
  }
}
