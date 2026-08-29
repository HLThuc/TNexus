
export class TelemetrySimpleData {
    timestamp!: Date;
    metricName: any;
    value: any;
}

export class TelemetryQueueData {
    timestamp!: Date;
    deviceId!: string;
    data!: Record<string, any>;
}
