import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceDataDto } from '@/devices/dto/device.dto';
import { RedisService } from '@/redis/redis.service';
import { validateInstance } from '@/shared/utils/common.util';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Queue } from 'bullmq';
import { AttributeWorkerService } from '../attributes/attribute.worker.service';
import { CommonJobEvent } from '../queue/events/common-queue.event';

@Injectable()
export class DeviceWorkerService {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
    private readonly attributeWorkerService: AttributeWorkerService,
  ) {}

  private async getDeviceStatusInterval(deviceInfo: DeviceData): Promise<number> {
    const redisKey = `att-interval:${deviceInfo.id}`;
    const cacheddelay = await this.redisService.get(redisKey);
    if (cacheddelay) return Number(cacheddelay);
    const deviceStatusInterval = await this.attributeWorkerService.getAttribute(
      deviceInfo.id,
      AttributeScopeEnum.SERVER,
      'deviceStatusInterval',
    );
    let delay = 30_000;
    if (typeof deviceStatusInterval === 'number' && deviceStatusInterval > 0) {
      delay = Math.max(deviceStatusInterval, 1000);
    }
    await this.redisService.set(redisKey, delay, 5);
    return delay;
  }

  async handleDeviceStatusEvent(deviceInfo: DeviceData): Promise<void> {
    const jobId = `device:status:${deviceInfo.id}`;
    const jobName = 'device:status';
    if (deviceInfo.status === DeviceStatusEnum.OFFLINE) {
      const delay = await this.getDeviceStatusInterval(deviceInfo);
      this.eventEmitter.emit(
        CommonJobEvent.EVENT,
        new CommonJobEvent({
          name: jobName,
          data: deviceInfo,
          opts: { jobId, removeOnComplete: true, delay },
          callback: async (queue: Queue) => {
            const existingJob = await queue.getJob(jobId);
            if (existingJob) {
              const jobData = validateInstance(DeviceDataDto, existingJob.data);
              const status = jobData.status;
              if (status === DeviceStatusEnum.OFFLINE) return false; // skip create a new job
            }
            return true;
          },
        }),
      );
    } else {
      this.eventEmitter.emit(
        CommonJobEvent.EVENT,
        new CommonJobEvent({
          name: jobName,
          data: deviceInfo,
          opts: { jobId, removeOnComplete: true },
          callback: async (queue: Queue) => {
            const existingJob = await queue.getJob(jobId);
            if (existingJob) {
              const jobData = validateInstance(DeviceDataDto, existingJob.data);
              const status = jobData.status;
              if (status === DeviceStatusEnum.OFFLINE) await queue.remove(jobId);
              return false;
            }
            return true;
          },
        }),
      );
    }
  }
}
