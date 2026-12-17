import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { CacheService } from './local-cache.service';

@Module({
  imports: [
    CacheModule.register({
      stores: [],
    }),
  ],
  exports: [CacheService],
  providers: [CacheService],
})
export class LocalCacheModule {}
