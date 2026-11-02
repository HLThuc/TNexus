import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RpcPersistentStatusEnum, RpcPersistentUpdateReturn } from '@/rpc/constants/rpc.data';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { SendRpcEvent } from '@/rpc/events/send-rpc.event';
import { MqttPrefixUrl } from '@/shared/configs/api-prefix.config';
import { isNullableJsonb } from '@/shared/utils/common.util';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { CommonJobEvent } from '../queue/events/common-queue.event';

@Injectable()
export class RpcWorkerService {
  constructor(
    @InjectRepository(RpcPersistent)
    private readonly rpcPersistentRepository: Repository<RpcPersistent>,
    private readonly deviceService: DeviceService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async handlePersistentResponse(device: DeviceData, rpcId: string, data: unknown): Promise<void> {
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
      RETURNING rpc_persistent.id, rpc_persistent.request, rpc_persistent.is_two_way;
    `,
      [deviceId, RpcPersistentStatusEnum.QUEUED, RpcPersistentStatusEnum.PROCESSING],
    );
    if (!queuedRpc[1]) return; // affect
    const rpcPers = queuedRpc[0];
    const rcp = rpcPers[0];
    const device = await this.deviceService.validateAndGetDevice(deviceId);
    const rpcWay = rcp.is_two_way ? 'twoway' : 'oneway';
    const requestTopic = `${MqttPrefixUrl}/${device.token}/rpc/${rpcWay}/request/${rcp.id}/persistent`;
    this.eventEmitter.emit(
      SendRpcEvent.EVENT,
      new SendRpcEvent({
        topic: requestTopic,
        data: rcp.request,
      }),
    );
  }
}
