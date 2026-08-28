import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Device } from "./entities/device.entity";
import { Repository } from "typeorm";
import { randomUUID } from "crypto";
import { UserService } from "@/users/user.service";
import { UpdateDeviceDto } from "./device.dto";
import { PaginationResponse } from "@/shared/dtos/pagination-response.dto";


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

    async getDeviceFromUserId(user_id: number, page: number, limit: number): Promise<{ data: Device[], pagination: PaginationResponse }> {
        await this.userService.validateUser(user_id);
        const total = await this.deviceRepository.count({
            where: {
                user_id: user_id,
            }
        })
        const totalPage = Math.ceil(total / limit);
        const offset = (page - 1) * limit;
        if (offset >= total) {
            throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
        }
        const devices = await this.deviceRepository.find({
            where: {
                user_id: user_id,
            },
            take: limit,
            skip: offset,
        });
        return {
            data: devices,
            pagination: {
                page: page,
                limit: limit,
                total_page: totalPage,
                total_item: total,
                can_next: page * limit < total,
                can_prev: page > 1,
            }
        };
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

    async updateDevice(data: UpdateDeviceDto): Promise<Device> {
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

    async validateDeviceOwnByUser(deviceId: number, userId: number): Promise<boolean> {
        return await this.deviceRepository.exists({
            where: {
                id: deviceId,
                user_id: userId,
            }
        });
    }
}
