import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isPlainObject } from '@/shared/utils/is-plain-object.util';
import { BadRequestException, Injectable, RequestTimeoutException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RpcPendingRequest, RpcPersistentStatusEnum, RpcRequest, RpcTypeEnum } from './constants/rpc.data';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { SendRpcEvent } from './events/send-rpc.event';

@Injectable()
export class RpcService {
  private readonly maxTimeout = 20_000;
  private pendingRequests = new Map<number, RpcPendingRequest>();
  private rpcId: number = 1;
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly deviceService: DeviceService,
    @InjectRepository(RpcPersistent)
    private readonly rpcPersistentRepository: Repository<RpcPersistent>,
  ) {}

  async sendRpcRequest(deviceId: string, rpcRequest: RpcRequest, currentUser: JwtPayload): Promise<unknown> {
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
        status: RpcPersistentStatusEnum.QUEUED,
        IsTwoWay: type === RpcTypeEnum.TWOWAY,
        expiresAt,
        timeout,
      });
      await this.rpcPersistentRepository.save(rpcPersistent);
      // TOOD: if device is offline then save redis cache and return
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

  handleResponse(rpcId: number, data: unknown): void {
    const pendingRequest = this.pendingRequests.get(rpcId);
    if (pendingRequest) {
      clearTimeout(pendingRequest.timer);
      this.pendingRequests.delete(rpcId);
      if (isPlainObject(data)) {
        pendingRequest.resolve(data);
      } else {
        pendingRequest.reject(new BadRequestException('invalid device data response'));
      }
    }
  }
}
