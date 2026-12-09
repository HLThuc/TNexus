import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RpcPersistentStatusEnum, RpcPersistentUpdateReturn } from '@/rpc/constants/rpc.data';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { CommonJobName, CommonJobUtil } from '@/shared/utils/common-job.util';
import { isNullableJsonb } from '@/shared/utils/common.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';

@Injectable()
export class RpcWorkerService {
  constructor(
    @InjectRepository(RpcPersistent)
    private readonly rpcPersistentRepository: Repository<RpcPersistent>,
    private readonly deviceService: DeviceService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async handlePersistentResponse(device: DeviceData, rpcId: string, dataStr: string): Promise<void> {
    let data: unknown = '';
    try {
      data = JSON.parse(dataStr);
    } catch {
      return;
    }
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
      CommonJobUtil.addJob(
        this.eventEmitter,
        CommonJobName.RPC_PERSISTENT,
        { deviceId: device.id },
        { delay: 350, removeOnComplete: true },
      );
    }
  }

  async sendRpcPersistentAfterOnline(deviceId: string): Promise<void> {
    if (!deviceId) return;
    const deviceStatus = await this.deviceService.getStatusById(deviceId);
    if (deviceStatus === DeviceStatusEnum.OFFLINE) return;
    // query next rpc persistent from db and set status to processing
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
    const rpc = rpcPers[0];
    const device = await this.deviceService.validateAndGetDevice(deviceId);
    MqttPublish.rpc(this.eventEmitter, device.token, rpc.is_two_way, rpc.id, rpc.request);
  }
}
