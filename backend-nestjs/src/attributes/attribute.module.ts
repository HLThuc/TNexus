import { DeviceModule } from '@/devices/device.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributeTransportController } from './attribute-transport.controller';
import { AttributeTransportService } from './attribute-transport.service';
import { AttributeController } from './attribute.controller';
import { AttributeInternalController } from './attribute.internal.controller';
import { AttributeService } from './attribute.service';
import { Attribute } from './entities/attribute.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Attribute]), UserModule, DeviceModule, RulesModule, RedisModule],
  exports: [AttributeService],
  controllers: [AttributeController, AttributeTransportController, AttributeInternalController],
  providers: [AttributeService, AttributeTransportService],
})
export class AttributesModule {}
