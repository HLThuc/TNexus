import { DeviceData } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RpcService } from '@/rpc/rpc.service';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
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
            await this.deviceService.handleStatusJob(job.data as DeviceData);
            break;

          case 'rpc:persistent':
            await this.rpcService.sendRpcPersistentAfterOnline((job.data as Record<string, string>).deviceId);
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
}
