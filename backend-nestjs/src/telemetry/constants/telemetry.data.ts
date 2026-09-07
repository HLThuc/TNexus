export class TelemetryQueueData {
  timestamp!: Date;
  deviceId!: string;
  data!: Record<string, any>;
}
export const TELEMETRY_REDIS_KEY = 'telemetry:queue';
