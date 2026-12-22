import { DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceDataDto } from '@/devices/dto/device.dto';
import { EventData, EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { EventService } from '@/events/event.service';
import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { DeviceIdDto } from '@/shared/dto/common.dto';
import { CommonJobName } from '@/shared/utils/common-job.util';
import { sleep, validateInstance } from '@/shared/utils/common.util';
import { RpcWorkerService } from '@/worker/rpc/rpc.worker.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Worker } from 'bullmq';

@Injectable()
export class CommonQueueWorker implements OnModuleInit, OnModuleDestroy {
  private lastRpcPersistentAt = 0;
  private commonWorker!: Worker;
  private readonly RPC_PERSISTENT_INTERVAL = 300;
  private readonly logger = new Logger(CommonQueueWorker.name);

  constructor(
    private readonly rpcWorkerService: RpcWorkerService,
    private readonly eventService: EventService,
  ) {}

  onModuleInit() {
    this.commonWorker = new Worker(
      QueueNameEnum.COMMON,
      async (job: Job) => {
        this.logger.log(`Processing common job: ${job.name}`);

        switch (job.name as CommonJobName) {
          case CommonJobName.DEVICE_STATUS:
            await this.handleDeviceStatus(job);
            break;

          case CommonJobName.RPC_PERSISTENT:
            await this.sendRpcPersistent(job);
            break;

          default:
            this.logger.warn(`Unknown job name: ${job.name}`);
        }
      },
      {
        connection: bullMqRedisClient,
        concurrency: 5,
      },
    );

    this.commonWorker.on('failed', (job, err) => {
      this.logger.error(`Job ${job?.id} (${job?.name}) failed: ${err.message}`);
    });
  }

  async onModuleDestroy() {
    await this.commonWorker?.close();
  }

  private async handleDeviceStatus(job: Job): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRpcPersistentAt;
    if (elapsed < this.RPC_PERSISTENT_INTERVAL) {
      await sleep(this.RPC_PERSISTENT_INTERVAL);
      this.lastRpcPersistentAt = now;
    }
    try {
      const deviceData = validateInstance(DeviceDataDto, job.data);
      const isOnline = deviceData.status === DeviceStatusEnum.ONLINE;
      const event: EventData = {
        type: isOnline ? EventTypeEnum.DEVICE_ONLINE : EventTypeEnum.DEVICE_OFFLINE,
        status: EventStatusEnum.ACTIVE,
        detail: { deviceId: deviceData.id },
        message: isOnline ? `device ${deviceData.name} is now online` : `device ${deviceData.name} is offline`,
      };
      await this.eventService.pushEvent(event, deviceData.userId);
    } catch (err) {
      this.logger.error(`handle device status error: ${err}`);
    }
  }

  private async sendRpcPersistent(job: Job): Promise<void> {
    try {
      const data = validateInstance(DeviceIdDto, job.data);
      await this.rpcWorkerService.sendRpcPersistentAfterOnline(data.deviceId);
    } catch (err) {
      this.logger.log(`error when send rpc persistent: ${err}`);
    }
  }
}
