import { Module } from '@nestjs/common';
import { Device } from './entities/device.entity';

@Module({
    exports: [Device],
    providers: [Device],
})
export class DeviceModule {}
