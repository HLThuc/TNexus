import { AuthService } from '@/auth/auth.service';
import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { UserWorkerModule } from '../users/user.worker.module';

@Module({
  imports: [
    UserWorkerModule,
    RedisModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: +configService.getOrThrow<number>('JWT_ACCESS_EXPIRES_IN') },
      }),
    }),
  ],
  exports: [AuthService],
  providers: [AuthService],
})
export class AuthWorkerModule {}
