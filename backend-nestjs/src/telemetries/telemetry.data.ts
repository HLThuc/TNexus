
export class TelemetrySimpleData {
    deviceId!: string;
    timestamp!: Date;
    metricName!: string;
    value: any;
}

export class TelemetryQueueData {
    timestamp!: Date;
    deviceId!: string;
    data!: Record<string, any>;
}
