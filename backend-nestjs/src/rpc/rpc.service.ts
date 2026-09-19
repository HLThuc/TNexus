import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isPlainObject } from '@/shared/utils/is-plain-object.util';
import { BadRequestException, Injectable, OnModuleInit, RequestTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import {
  RpcPendingRequest,
  rpcPersistentRaw,
  RpcPersistentStatusEnum,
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
  ) {}

  onModuleInit() {
    this.maxQueued = +this.configService.get<number>('RPC_PERSISTENT_MAX_QUEUED', 5);
  }

  async sendRpcRequest(deviceId: string, rpcRequest: RpcRequest, currentUser: JwtPayload): Promise<undefined | string> {
    const { data, timeout, type, persistent } = rpcRequest;
    const device = await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const currentRpcId = this.rpcId;
    this.rpcId = (this.rpcId % 65535) + 1;
    const requestTopic = `${MqttPrefixUrl}/${device.token}/rpc/request/${currentRpcId}`;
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
      const deviceStatus = await this.deviceService.getStatus(deviceId);
      if (deviceStatus === DeviceStatusEnum.OFFLINE) {
        const queuedCount = await this.rpcPersistentRepository.count({
          where: {
            deviceId,
            expiresAt: MoreThan(new Date()),
          },
        });
        if (queuedCount >= this.maxQueued) {
          throw new BadRequestException('The device command queue is full; please wait for the device to respond.');
        }
        rpcPersistent.status = RpcPersistentStatusEnum.QUEUED;
      }
      const res = await this.rpcPersistentRepository.save(rpcPersistent);
      return res.id;
    }
    if (type === RpcTypeEnum.ONEWAY) {
      this.eventEmitter.emit(
        SendRpcEvent.EVENT,
        new SendRpcEvent({
          topic: requestTopic,
          data,
        }),
      );
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pendingRequests.delete(currentRpcId);
          reject(new RequestTimeoutException(`RPC Request ${currentRpcId} timed out!`));
        },
        Math.min(this.maxTimeout, timeout),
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

  async handleResponse(deviceId: string, rpcId: number, data: unknown): Promise<void> {
    const pendingRequest = this.pendingRequests.get(rpcId);
    if (pendingRequest) {
      clearTimeout(pendingRequest.timer);
      this.pendingRequests.delete(rpcId);
      if (isPlainObject(data)) {
        pendingRequest.resolve(undefined);
      } else {
        pendingRequest.reject(new BadRequestException('invalid device data response'));
      }
    } else {
      // TOOD check is persistent, check fail case (timeout after set status processing)
      await this.rpcPersistentRepository.update(
        { deviceId },
        {
          status: RpcPersistentStatusEnum.SUCCESSFUL,
          response: data as any, //TODO type check
        },
      );
      return;
    }
  }

  async sendRpcPersistentAfterOnline(deviceId: string): Promise<void> {
    const queuedRpc = await this.rpcPersistentRepository
      .createQueryBuilder()
      .update()
      .set({ status: RpcPersistentStatusEnum.PROCESSING, updatedAt: new Date() })
      .where('device_id = :deviceId', { deviceId })
      .andWhere('status = :status', { status: RpcPersistentStatusEnum.QUEUED })
      .andWhere('expires_at > NOW()')
      .returning('*')
      .execute();
    const rpcPers = queuedRpc.raw as rpcPersistentRaw[];
    if (!rpcPers.length) return;
    const device = await this.deviceService.validateAndGetDevice(deviceId);
    const requestTopic = `${MqttPrefixUrl}/${device.token}/rpc/request/`;
    console.log('data: ', rpcPers);
    rpcPers.forEach((rpc) => {
      this.eventEmitter.emit(
        SendRpcEvent.EVENT,
        new SendRpcEvent({
          topic: requestTopic + rpc.id,
          data: rpc.request,
        }),
      );
    });
  }
}
