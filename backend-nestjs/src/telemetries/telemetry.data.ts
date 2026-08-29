
export class TelemetrySimpleData {
    timestamp!: Date;
    metricName: any;
    value: any;
}

export class TelemetryQueueData {
    timestamp!: Date;
    deviceId!: number;
    data!: Record<string, any>;
}
