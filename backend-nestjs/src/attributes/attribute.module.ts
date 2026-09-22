import { DeviceModule } from '@/devices/device.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributeController } from './attribute.controller';
import { AttributeService } from './attribute.service';
import { Attribute } from './entities/attribute.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Attribute]), UserModule, DeviceModule, RulesModule, RedisModule],
  exports: [AttributeService],
  controllers: [AttributeController],
  providers: [AttributeService],
})
export class AttributesModule {}
