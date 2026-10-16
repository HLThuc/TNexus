import { DeviceService } from '@/devices/device.service';
import { DeviceDataDto, DeviceIdDto } from '@/devices/dto/device.dto';
import { RpcService } from '@/rpc/rpc.service';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { validateInstance } from '@/shared/utils/common.util';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import { QueueNameEnum } from '../constants/rule-queue.data';

@Injectable()
export class CommonQueueWorker implements OnModuleInit, OnModuleDestroy {
  private commonWorker!: Worker;
  private readonly logger = new Logger(CommonQueueWorker.name);

  constructor(
    private readonly deviceService: DeviceService,
    private readonly rpcService: RpcService,
  ) {}

  onModuleInit() {
    this.commonWorker = new Worker(
      QueueNameEnum.COMMON,
      async (job: Job) => {
        this.logger.log(`Processing common job: ${job.name}`);

        switch (job.name) {
          case 'device:status':
            await this.handleDeviceStatus(job);
            break;

          case 'rpc:persistent':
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
    try {
      const data = await validateInstance(DeviceDataDto, job.data);
      await this.deviceService.handleStatusJob(data);
    } catch (err) {
      this.logger.error(`handle device status error: ${err}`);
    }
  }

  private async sendRpcPersistent(job: Job): Promise<void> {
    try {
      const data = await validateInstance(DeviceIdDto, job.data);
      await this.rpcService.sendRpcPersistentAfterOnline(data.deviceId);
    } catch (err) {
      this.logger.log(`error when send rpc persistent: ${err}`);
    }
  }
}
