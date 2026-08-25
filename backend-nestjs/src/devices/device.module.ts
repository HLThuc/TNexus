import { Module } from '@nestjs/common';
import { Device } from './entities/device.entity';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from '@/users/user.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Device]),
        UserModule,
    ],
    exports: [DeviceService],
    controllers: [DeviceController],
    providers: [DeviceService]
})
export class DeviceModule {}
