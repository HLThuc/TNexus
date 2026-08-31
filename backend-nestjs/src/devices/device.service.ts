import { ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Device } from "./entities/device.entity";
import { Repository } from "typeorm";
import { randomUUID } from "crypto";
import { UserService } from "@/users/user.service";
import { CreateDeviceDto, UpdateDeviceDto } from "./device.dto";
import { PaginationResponse } from "@/shared/dtos/pagination-response.dto";
import { CurrentUserDto } from "@/users/user.dto";
import { UserRoleEnum, UserRoleMap } from "@/users/user.data";


@Injectable()
export class DeviceService {
    private logger = new Logger(DeviceService.name);
    constructor(
        @InjectRepository(Device)
        private deviceRepository: Repository<Device>,
        private userService: UserService,
    ) {}

    async createDevice(payload: CreateDeviceDto, currentUser: CurrentUserDto): Promise<Device> {
        // if userId in query param and this userId different to current user id
        if (payload.userId && payload.userId !== currentUser.id) {
            const deviceOwner = await this.userService.validateAndGetUser(payload.userId);
            // Only administrators with a higher-level role have the authority to create devices for users with a lower-level role.
            if (UserRoleMap[currentUser.role] >= UserRoleMap[deviceOwner.role]) {
                throw new ForbiddenException('You do not have the authority to create device for this userId.');
            }
        }
        const userId = payload.userId || currentUser.id;
        const newDevice = this.deviceRepository.create({
            name: payload.name,
            userId: userId,
            token: randomUUID(),
        });
        const res = await this.deviceRepository.save(newDevice);
        if (!res) {
            throw new HttpException('create new device failed', HttpStatus.BAD_REQUEST);
        }
        return res;
    }

    async getDeviceFromUserId(userId: string|undefined, currentUser: CurrentUserDto, page: number, limit: number): Promise<{
        data: Device[],
        pagination: PaginationResponse
    }> {
        if (userId && currentUser.id !== userId && currentUser.role === UserRoleEnum.USER) {
            throw new ForbiddenException('You do not have sufficient permissions to view information from this device.');
        }
        userId = userId || currentUser.id;
        const findAll = (currentUser.role === UserRoleEnum.SUPPER_ADMIN) && (userId === currentUser.id)
        await this.userService.validateAndGetUser(userId);
        const total = findAll ?
            await this.deviceRepository.count() :
            await this.deviceRepository
                .createQueryBuilder('device')
                .innerJoin('device.user', 'user')
                .where('user.id = :userId', { userId })
                .orWhere('user.parent_id = :userId', { userId })
                .getCount();
        if (!total) {
            return {
                data: [],
                pagination: {
                    page: page,
                    limit: limit,
                    totalPage: 0,
                    totalItem: 0,
                    canNext: false,
                    canPrev: false,
                }
            };
        }
        const totalPage = Math.ceil(total / limit);
        const offset = (page - 1) * limit;
        if (offset >= total) {
            throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
        }
        const devices = findAll ?
            await this.deviceRepository.find({
                take: limit,
                skip: offset,
            }) :
            await this.deviceRepository
                .createQueryBuilder('device')
                .innerJoin('device.user', 'user')
                .where('user.id = :userId', { userId })
                .orWhere('user.parent_id = :userId', { userId })
                .take(limit)
                .skip(offset)
                .getMany();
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

    async updateDevice(payload: UpdateDeviceDto, currentUser: CurrentUserDto): Promise<Device> {
        const device = await this.getDeviceById(payload.id);
        if (!device) {
            throw new NotFoundException('device not found');
        }
        // case not device owner
        if (device.userId !== currentUser.id) {
            const deviceOwner = await this.userService.validateAndGetUser(payload.userId);
            /* Only administrators with a higher-level role have the authority to
                update the device belonging to a user with a lower-level role. */
            if (UserRoleMap[currentUser.role] >= UserRoleMap[deviceOwner.role]) {
                throw new ForbiddenException('You do not have the authority to update this device');
            }
        }
        device.name = payload.name;
        device.userId = payload.userId;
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
