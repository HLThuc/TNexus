import { TelemetryActionData } from '../data/common.data';

export class TelemetryActionEvent {
  constructor(public readonly tlActionData: TelemetryActionData) {}

  static readonly EVENT = 'telemetry.action';
}
