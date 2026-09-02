import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Attribute } from './entities/attribute.entity';
import { AttributeController } from './attribute.controller';
import { AttributeService } from './attribute.service';
import { UserModule } from '@/users/user.module';
import { DeviceModule } from '@/devices/device.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Attribute]),
        UserModule,
        DeviceModule,
    ],
    exports: [AttributeService],
    controllers: [AttributeController],
    providers: [AttributeService],
})
export class AttributesModule {}
