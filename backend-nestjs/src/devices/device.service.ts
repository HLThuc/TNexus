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

    async createDevice(userId: string, name: string): Promise<Device> {
        const newDevice = this.deviceRepository.create({
            name: name,
            userId: userId,
            token: randomUUID(),
        })
        const res = await this.deviceRepository.save(newDevice);
        if (!res) {
            throw new HttpException('create new device failed', HttpStatus.BAD_REQUEST);
        }
        return res;
    }

    async getDeviceFromUserId(userId: string, page: number, limit: number): Promise<{ data: Device[], pagination: PaginationResponse }> {
        await this.userService.validateUser(userId);
        const total = await this.deviceRepository.count({
            where: {
                userId: userId,
            }
        })
        const totalPage = Math.ceil(total / limit);
        const offset = (page - 1) * limit;
        if (offset >= total) {
            throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
        }
        const devices = await this.deviceRepository.find({
            where: {
                userId: userId,
            },
            take: limit,
            skip: offset,
        });
        return {
            data: devices,
            pagination: {
                page: page,
                limit: limit,
                totalPage: totalPage,
                totalItem: total,
                canNext: page * limit < total,
                canPrev: page > 1,
            }
        };
    }

    async getDeviceById(id: string): Promise<Device> {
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
        device.userId = data.userId;
        return await this.deviceRepository.save(device);
    }

    async deleteDevice(id: string): Promise<void> {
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

    async validateDeviceOwnByUser(deviceId: string, userId: string): Promise<boolean> {
        return await this.deviceRepository.exists({
            where: {
                id: deviceId,
                userId: userId,
            }
        });
    }
}
