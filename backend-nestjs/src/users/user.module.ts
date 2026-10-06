// src/user/user.module.ts
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { SuperAdminSeed } from './seeds/super-admin.seed';
import { UserController } from './user.controller';
import { UserService } from './user.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), JwtModule.register({}), RateLimitModule],
  providers: [UserService, SuperAdminSeed],
  controllers: [UserController],
  exports: [UserService],
})
export class UserModule {}
