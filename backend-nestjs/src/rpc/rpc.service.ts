import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { PaginationResponse } from '@/shared/dto/pagination.dto';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RpcPersistentUtil } from '@/shared/utils/rpc.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  RequestTimeoutException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { RpcPendingRequest, RpcPersistentStatusEnum, RpcRequest } from './constants/rpc.data';
import { RpcPersistent } from './entities/rpc-persistent.entity';

@Injectable()
export class RpcService implements OnModuleInit {
  private readonly maxTimeout = 20_000;
  // Tracks pending RPC requests that are waiting for responses
  private pendingRequests = new Map<string, RpcPendingRequest>();
  private maxQueued: number = 5;

  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
    private readonly deviceService: DeviceService,
    private readonly redisService: RedisService,
    @InjectRepository(RpcPersistent)
    private readonly rpcPersistentRepository: Repository<RpcPersistent>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit() {
    this.maxQueued = +this.configService.get<number>('RPC_PERSISTENT_MAX_QUEUED', 5);
  }

  /**
   * Validates that the device has not exceeded its persistent queue limit.
   * Uses advisory locking to ensure thread safety during concurrent operations.
   * @param rpcPersistent - The RPC persistent entity to validate
   * @param deviceId - The ID of the device associated with this request
   */
  private async validatePersistentQueueLimit(rpcPersistent: RpcPersistent, deviceId: string): Promise<RpcPersistent> {
    return await this.dataSource.transaction(async (manager) => {
      // Acquire advisory lock for thread safety
      await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('rpc-persi:' || $1, 0))`, [deviceId]);

      // Count existing queued requests for the device
      const count = await manager.count(RpcPersistent, {
        where: {
          deviceId,
          expiresAt: MoreThan(new Date()),
          status: RpcPersistentStatusEnum.QUEUED,
        },
      });

      if (count >= this.maxQueued) {
        throw new BadRequestException(ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL);
      }

      return await manager.save(RpcPersistent, rpcPersistent);
    });
  }

  /**
   * Saves an RPC request to persistent storage.
   * Handles both one-way and two-way RPC requests.
   * @param deviceId - The ID of the device
   * @param rpcRequest - The RPC request data
   * @param isTwoWay - Whether this is a two-way (request-response) RPC
   */
  private async saveRpcPersistent(deviceId: string, rpcRequest: RpcRequest, isTwoWay: boolean): Promise<RpcPersistent> {
    const { data, timeout } = rpcRequest;
    const expiresAt = new Date();
    expiresAt.setTime(expiresAt.getTime() + timeout * 1000);

    // Create RPC persistent entity
    const rpcPersistent = this.rpcPersistentRepository.create({
      deviceId,
      status: isTwoWay ? RpcPersistentStatusEnum.PROCESSING : RpcPersistentStatusEnum.SUCCESSFUL,
      isTwoWay,
      expiresAt,
      timeout,
      request: data,
    });

    const deviceStatus = await this.deviceService.getStatusById(deviceId);

    // If device is offline, queue the request
    if (deviceStatus === DeviceStatusEnum.OFFLINE) {
      rpcPersistent.status = RpcPersistentStatusEnum.QUEUED;
      return await this.validatePersistentQueueLimit(rpcPersistent, deviceId);
    }

    return await this.rpcPersistentRepository.save(rpcPersistent);
  }

  /**
   * Sends a one-way RPC request to a device.
   * If persistent is true, saves the request for later processing.
   * @param deviceId - The ID of the target device
   * @param rpcRequest - The RPC request data
   * @param currentUser - Current user's JWT payload
   */
  async sendRpcOnewayRequest(
    deviceId: string,
    rpcRequest: RpcRequest,
    currentUser: JwtPayload,
  ): Promise<undefined | string> {
    const { data, persistent } = rpcRequest;
    const device = await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const currentRpcId = randomUUID();

    if (persistent) {
      const savedRpcPersistent = await this.saveRpcPersistent(deviceId, rpcRequest, false);
      return savedRpcPersistent.id;
    }

    // Send one-way RPC via MQTT
    MqttPublish.rpc(this.eventEmitter, device.token, false, currentRpcId, data);
  }

  /**
   * Sends a two-way RPC request to a device.
   * Waits for response or saves persistent request if needed.
   * @param deviceId - The ID of the target device
   * @param rpcRequest - The RPC request data
   * @param currentUser - Current user's JWT payload
   */
  async sendRpcTwowayRequest(
    deviceId: string,
    rpcRequest: RpcRequest,
    currentUser: JwtPayload,
  ): Promise<{ id?: string; data?: unknown }> {
    const { data, timeout, persistent } = rpcRequest;
    const device = await this.deviceService.validateDeviceOwnership(deviceId, currentUser);

    if (persistent) {
      const savedRpcPersistent = await this.saveRpcPersistent(deviceId, rpcRequest, true);
      // Save RPC ID to Redis for tracking
      await RpcPersistentUtil.saveRpcPersistentId(this.redisService, savedRpcPersistent.id, savedRpcPersistent.timeout);

      // Send two-way RPC via MQTT and return the persistent ID
      MqttPublish.rpc(this.eventEmitter, device.token, true, savedRpcPersistent.id, data);
      return { id: savedRpcPersistent.id };
    }

    const currentRpcId = randomUUID();

    // Handle one-way request with timeout mechanism
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pendingRequests.delete(currentRpcId);
          reject(new RequestTimeoutException(`RPC Request ${currentRpcId} timed out!`));
        },
        Math.min(this.maxTimeout, timeout * 1000),
      );

      // Store pending request with timeout handling
      this.pendingRequests.set(currentRpcId, { resolve, reject, timer });
      MqttPublish.rpc(this.eventEmitter, device.token, true, currentRpcId, data);
    });

    return { data: result };
  }

  /**
   * Handles RPC response from device and resolves pending requests.
   * @param rpcId - The ID of the RPC request
   * @param data - The response data from the device
   */
  handleResponse(rpcId: string, data: unknown): void {
    const pendingRequest = this.pendingRequests.get(rpcId);
    if (pendingRequest) {
      clearTimeout(pendingRequest.timer);
      this.pendingRequests.delete(rpcId);
      pendingRequest.resolve(data);
    }
  }

  /**
   * Gets all persistent RPC requests for a device with pagination.
   * @param deviceId - The ID of the target device
   * @param page - Page number for pagination
   * @param limit - Number of items per page
   */
  async getRpcPersistentByDeviceId(
    deviceId: string,
    page: number,
    limit: number,
  ): Promise<{ data: RpcPersistent[]; pagination: PaginationResponse }> {
    const now = new Date();
    const totalItem = await this.rpcPersistentRepository.count({
      where: { deviceId },
    });

    const totalPage = Math.ceil(totalItem / limit);

    if (page > totalPage || !totalItem) {
      return {
        data: [],
        pagination: {
          page,
          limit,
          totalItem,
          totalPage,
          canNext: page < totalPage,
          canPrev: page > 1,
        },
      };
    }

    const res = await this.rpcPersistentRepository.find({
      where: { deviceId },
      take: limit,
      skip: limit * (page - 1),
    });

    // Update status of expired requests
    const data = res.map((item) => {
      if (item.expiresAt <= now) {
        if (item.status === RpcPersistentStatusEnum.PROCESSING) {
          item.status = RpcPersistentStatusEnum.FAILED;
        } else if (item.status === RpcPersistentStatusEnum.QUEUED) {
          item.status = RpcPersistentStatusEnum.EXPIRED;
        }
      }
      return item;
    });

    return {
      data,
      pagination: {
        page,
        limit,
        totalItem,
        totalPage,
        canNext: page < totalPage,
        canPrev: page > 1,
      },
    };
  }

  /**
   * Gets a specific persistent RPC request by ID.
   * @param id - The ID of the RPC request
   */
  async getRpcPersistentById(id: string): Promise<RpcPersistent> {
    const rpcPersis = await this.rpcPersistentRepository.findOne({
      where: {
        id,
      },
    });

    if (!rpcPersis) {
      throw new NotFoundException(ExceptionMessages.RPC_PERSISTENT_ID_NOT_AVAILABLE);
    }

    const now = new Date();

    // Update status of expired requests
    if (rpcPersis.expiresAt <= now) {
      if (rpcPersis.status === RpcPersistentStatusEnum.PROCESSING) {
        rpcPersis.status = RpcPersistentStatusEnum.FAILED;
      } else if (rpcPersis.status === RpcPersistentStatusEnum.QUEUED) {
        rpcPersis.status = RpcPersistentStatusEnum.EXPIRED;
      }
    }

    return rpcPersis;
  }

  /**
   * Deletes a persistent RPC request by ID.
   * @param id - The ID of the RPC request to delete
   */
  async deleteRpcPersistent(id: string): Promise<boolean> {
    const res = await this.rpcPersistentRepository.delete({
      id,
    });

    if (res.affected === 0) {
      return false;
    }

    return true;
  }
}
