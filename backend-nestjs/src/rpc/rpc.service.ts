import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { PaginationResponse } from '@/shared/dtos/pagination.dto';
import { isNullableJsonb, isPlainObject } from '@/shared/utils/common.util';
import { CommonJobEvent } from '@/worker/queue/events/common-queue.event';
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
import { DataSource, MoreThan, Repository } from 'typeorm';
import {
  RpcPendingRequest,
  RpcPersistentStatusEnum,
  RpcPersistentUpdateReturn,
  RpcRequest,
  RpcTypeEnum,
} from './constants/rpc.data';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { SendRpcEvent } from './events/send-rpc.event';

@Injectable()
export class RpcService implements OnModuleInit {
  private readonly maxTimeout = 20_000;
  private pendingRequests = new Map<number, RpcPendingRequest>();
  private rpcId: number = 1;
  private maxQueued: number = 5;
  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
    private readonly deviceService: DeviceService,
    @InjectRepository(RpcPersistent)
    private readonly rpcPersistentRepository: Repository<RpcPersistent>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit() {
    this.maxQueued = +this.configService.get<number>('RPC_PERSISTENT_MAX_QUEUED', 5);
  }

  async sendRpcRequest(deviceId: string, rpcRequest: RpcRequest, currentUser: JwtPayload): Promise<undefined | string> {
    const { data, timeout, type, persistent } = rpcRequest;
    const device = await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const currentRpcId = this.rpcId;
    this.rpcId = (this.rpcId % 65535) + 1;
    let requestTopic = `${MqttPrefixUrl}/${device.token}/rpc/request`;
    if (persistent) {
      const expiresAt = new Date();
      expiresAt.setTime(expiresAt.getTime() + timeout * 1000);
      const rpcPersistent = this.rpcPersistentRepository.create({
        deviceId,
        status: RpcPersistentStatusEnum.PROCESSING,
        IsTwoWay: type === RpcTypeEnum.TWOWAY,
        expiresAt,
        timeout,
        request: data,
      });
      const deviceStatus = await this.deviceService.getStatusById(deviceId);
      // if device offline, queue this rpc request
      if (deviceStatus === DeviceStatusEnum.OFFLINE) {
        rpcPersistent.status = RpcPersistentStatusEnum.QUEUED;
        const res = await this.dataSource.transaction(async (manager) => {
          await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('rpc-persi:' || $1, 0))`, [deviceId]);
          const count = await manager.count(RpcPersistent, {
            where: {
              deviceId,
              expiresAt: MoreThan(new Date()),
              status: RpcPersistentStatusEnum.QUEUED,
            },
          });
          if (count >= this.maxQueued) {
            throw new BadRequestException('The device command queue is full; please wait for the device to respond.');
          }
          return await manager.save(RpcPersistent, rpcPersistent);
        });
        return res.id;
      }
      const res = await this.rpcPersistentRepository.save(rpcPersistent);
      requestTopic = `${requestTopic}/${res.id}/persistent`;
      this.eventEmitter.emit(
        SendRpcEvent.EVENT,
        new SendRpcEvent({
          topic: requestTopic,
          data,
        }),
      );
      return res.id;
    }
    requestTopic = `${requestTopic}/${currentRpcId}`;
    if (type === RpcTypeEnum.ONEWAY) {
      this.eventEmitter.emit(
        SendRpcEvent.EVENT,
        new SendRpcEvent({
          topic: requestTopic,
          data,
        }),
      );
      return;
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pendingRequests.delete(currentRpcId);
          reject(new RequestTimeoutException(`RPC Request ${currentRpcId} timed out!`));
        },
        Math.min(this.maxTimeout, timeout * 1000),
      );
      this.pendingRequests.set(currentRpcId, { resolve, reject, timer });
      this.eventEmitter.emit(
        SendRpcEvent.EVENT,
        new SendRpcEvent({
          topic: requestTopic,
          data,
        }),
      );
    });
  }

  async handleResponse(device: DeviceData, rpcId: string, data: unknown, persistent: boolean): Promise<void> {
    const rpcIdNumber = Number(rpcId);
    const pendingRequest = this.pendingRequests.get(rpcIdNumber);
    if (pendingRequest) {
      clearTimeout(pendingRequest.timer);
      this.pendingRequests.delete(rpcIdNumber);
      if (isPlainObject(data)) {
        pendingRequest.resolve(undefined);
      } else {
        pendingRequest.reject(new BadRequestException('invalid device data response'));
      }
    } else if (persistent) {
      if (!isNullableJsonb(data)) return;
      const rpcPers = await this.rpcPersistentRepository.findOne({
        where: {
          id: rpcId,
          status: RpcPersistentStatusEnum.PROCESSING,
          expiresAt: MoreThan(new Date()),
        },
      });
      if (!rpcPers) return;
      rpcPers.status = RpcPersistentStatusEnum.SUCCESSFUL;
      rpcPers.response = data;
      await this.rpcPersistentRepository.save(rpcPers);
      // continue next one queued in DB
      const deviceStatus = await this.deviceService.getStatusByToken(device.token);
      if (deviceStatus === DeviceStatusEnum.ONLINE) {
        this.eventEmitter.emit(
          CommonJobEvent.EVENT,
          new CommonJobEvent({
            name: 'rpc:persistent',
            data: { deviceId: device.id },
            opts: { delay: 350, removeOnComplete: true },
          }),
        );
      }
    }
  }

  async sendRpcPersistentAfterOnline(deviceId: string): Promise<void> {
    if (!deviceId) return;
    const deviceStatus = await this.deviceService.getStatusById(deviceId);
    if (deviceStatus === DeviceStatusEnum.OFFLINE) return;
    const queuedRpc: RpcPersistentUpdateReturn = await this.rpcPersistentRepository.query(
      `
      WITH target AS (
        SELECT id 
        FROM rpc_persistent 
        WHERE device_id = $1 
          AND status = $2 
          AND expires_at > NOW()
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE rpc_persistent 
      SET status = $3, updated_at = NOW()
      FROM target
      WHERE rpc_persistent.id = target.id
      RETURNING rpc_persistent.id, rpc_persistent.request;
    `,
      [deviceId, RpcPersistentStatusEnum.QUEUED, RpcPersistentStatusEnum.PROCESSING],
    );
    if (!queuedRpc[1]) return; // affect
    const rpcPers = queuedRpc[0];
    const rcp = rpcPers[0];
    const device = await this.deviceService.validateAndGetDevice(deviceId);
    const requestTopic = `${MqttPrefixUrl}/${device.token}/rpc/request/${rcp.id}/persistent`;
    this.eventEmitter.emit(
      SendRpcEvent.EVENT,
      new SendRpcEvent({
        topic: requestTopic,
        data: rcp.request,
      }),
    );
  }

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

  async getRpcPersistentById(id: string): Promise<RpcPersistent> {
    const rpcPersis = await this.rpcPersistentRepository.findOne({
      where: {
        id,
      },
    });
    if (!rpcPersis) {
      throw new NotFoundException('rpc persistent id is not avaiable!');
    }
    const now = new Date();
    if (rpcPersis.expiresAt <= now) {
      if (rpcPersis.status === RpcPersistentStatusEnum.PROCESSING) {
        rpcPersis.status = RpcPersistentStatusEnum.FAILED;
      } else if (rpcPersis.status === RpcPersistentStatusEnum.QUEUED) {
        rpcPersis.status = RpcPersistentStatusEnum.EXPIRED;
      }
    }
    return rpcPersis;
  }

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
