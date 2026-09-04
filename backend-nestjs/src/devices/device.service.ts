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
            await this.userService.validateUserManager(currentUser, payload.userId);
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
        if (userId && currentUser.id !== userId) {
            await this.userService.validateUserManager(currentUser, userId);
        }
        userId = userId || currentUser.id;
        // if superadmin wanna retrieve their own devices then findAll
        const findAll = (currentUser.role === UserRoleEnum.SUPER_ADMIN) && (userId === currentUser.id)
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
        const device = await this.validateDeviceOwnership(payload.id, currentUser);
        device.name = payload.name;
        device.userId = payload.userId;
        return await this.deviceRepository.save(device);
    }

    async deleteDevice(currentUser: CurrentUserDto, id: string): Promise<void> {
        await this.validateDeviceOwnership(id, currentUser);
        const res = await this.deviceRepository.delete({
            id: id,
        });
        if (res.affected === 0) {
            throw new HttpException('delete device failed', HttpStatus.BAD_REQUEST);
        }
    }

    async validateAndGetDevice(deviceId: string): Promise<Device> {
        const device = await this.deviceRepository.findOne({
            where: {
                id: deviceId,
            }
        });
        if (!device) {
            throw new NotFoundException('device not found');
        }
        return device;
    }

    async validateDeviceOwnership(deviceId: string, currentUser: CurrentUserDto): Promise<Device>{
        const device = await this.validateAndGetDevice(deviceId);
        if (device.userId === currentUser.id || currentUser.role === UserRoleEnum.SUPER_ADMIN) return device;
        if (currentUser.role === UserRoleEnum.USER) {
            throw new ForbiddenException('The user role does not have permission to perform this action for other users.');
        }
        const targetUser = await this.userService.validateAndGetUser(device.userId);
        // Case current User is admin role, who are manager of device owner with user role
        if (targetUser.parentId !== currentUser.id) {
            throw new ForbiddenException('You do not have the authority to perform this action for this userId.');
        }
        return device;
    }
}
