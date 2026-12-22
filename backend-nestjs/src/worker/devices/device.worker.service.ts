import { DeviceData, DeviceStatusEnum } from '@/devices/constants/device.data';
import { DeviceDataDto } from '@/devices/dto/device.dto';
import { CommonJobName, CommonJobUtil } from '@/shared/utils/common-job.util';
import { validateInstance } from '@/shared/utils/common.util';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JobsOptions, Queue } from 'bullmq';

@Injectable()
export class DeviceWorkerService {
  constructor(private readonly eventEmitter: EventEmitter2) {}

  /**
   * Gets the device status interval from cache or retrieves it via attribute service.
   * Caches the result in Redis with a TTL of 5 seconds to avoid repeated lookups.
   */
  private getDeviceStatusInterval(): number {
    // TODO: get attribute here
    const delay = 30_000; // Default delay of 30 seconds
    return delay;
  }

  /**
   * Handles device status events by creating or removing BullMQ jobs based on device status.
   * For OFFLINE devices: creates a job with calculated interval delay to check status
   * For ONLINE devices: removes any existing status checking job
   */
  handleDeviceStatusEvent(deviceInfo: DeviceData): void {
    const jobId = `device:status:${deviceInfo.id}`;

    if (deviceInfo.status === DeviceStatusEnum.OFFLINE) {
      // Get the appropriate delay for offline status checking
      const delay = this.getDeviceStatusInterval();

      const opts: JobsOptions = { jobId, removeOnComplete: true, delay };
      CommonJobUtil.addJob(this.eventEmitter, CommonJobName.DEVICE_STATUS, deviceInfo, opts, async (queue: Queue) => {
        // Check if a job already exists for this device
        const existingJob = await queue.getJob(jobId);

        if (existingJob) {
          // Validate the existing job data as DeviceDataDto
          const jobData = validateInstance(DeviceDataDto, existingJob.data);
          const status = jobData.status;

          // Skip creating new job if device is already offline
          if (status === DeviceStatusEnum.OFFLINE) return false;
        }

        // Allow creation of a new job for this device
        return true;
      });
    } else {
      // For ONLINE devices, remove any existing status checking jobs
      const opts: JobsOptions = { jobId, removeOnComplete: true };
      CommonJobUtil.addJob(this.eventEmitter, CommonJobName.DEVICE_STATUS, deviceInfo, opts, async (queue: Queue) => {
        // Check if a job already exists for this device
        const existingJob = await queue.getJob(jobId);

        if (existingJob) {
          // Validate the existing job data as DeviceDataDto
          const jobData = validateInstance(DeviceDataDto, existingJob.data);
          const status = jobData.status;

          // Remove the job if device is now online and there's an existing offline job
          if (status === DeviceStatusEnum.OFFLINE) await queue.remove(jobId);

          // Don't create a new job for online devices
          return false;
        }
        CommonJobUtil.addJob(
          this.eventEmitter,
          CommonJobName.RPC_PERSISTENT,
          { deviceId: deviceInfo.id },
          { delay: 350, removeOnComplete: true },
        );

        // Allow creation of a new job for this device
        return true;
      });
    }
  }
}
