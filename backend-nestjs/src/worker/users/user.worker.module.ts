import { LocalCacheModule } from '@/local-cache/local-cache.module';
import { RedisModule } from '@/redis/redis.module';
import { User } from '@/users/entities/user.entity';
import { UserService } from '@/users/user.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [TypeOrmModule.forFeature([User]), RedisModule, LocalCacheModule],
  exports: [UserService],
  providers: [UserService],
})
export class UserWorkerModule {}
