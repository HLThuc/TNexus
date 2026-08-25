import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Device } from "./entities/device.entity";
import { Repository } from "typeorm";
import { randomUUID } from "crypto";
import { UserService } from "@/users/user.service";
import { updateDeviceDto } from "./device.dto";


@Injectable()
export class DeviceService {
    private logger = new Logger(DeviceService.name);
    constructor(
        @InjectRepository(Device)
        private deviceRepository: Repository<Device>,
        private userService: UserService,
    ) {}

    async createDevice(user_id: number, name: string): Promise<Device> {
        const newDevice = this.deviceRepository.create({
            name: name,
            user_id: user_id,
            token: randomUUID(),
        })
        const res = await this.deviceRepository.save(newDevice);
        if (!res) {
            throw new HttpException('create new device failed', HttpStatus.BAD_REQUEST);
        }
        return res;
    }

    async getDeviceFromUserId(user_id: number): Promise<Device[]> {
        await this.userService.validateUser(user_id);
        const devices = await this.deviceRepository.find({
            where: {
                user_id: user_id
            }
        });
        return devices;
    }

    async getDeviceById(id: number): Promise<Device> {
        const device = await this.deviceRepository.findOne({
            where: {
                id: id,
            }
        });
        if (!device) {
            throw new HttpException('device not found!', HttpStatus.NOT_FOUND);
        }
        return device;
    }

    async updateDevice(data: updateDeviceDto): Promise<Device> {
        const device = await this.getDeviceById(data.id);
        device.name = data.name;
        device.user_id = data.user_id;
        return await this.deviceRepository.save(device);
    }

    async deleteDevice(id: number): Promise<void> {
        const device = await this.getDeviceById(id);
        if (!device) {
            throw new HttpException('device not found', HttpStatus.NOT_FOUND);
        }
        const res = await this.deviceRepository.delete({
            id: id,
        });
        if (res.affected === 0) {
            throw new HttpException('delete device failed', HttpStatus.BAD_REQUEST);
        }
    }
}
