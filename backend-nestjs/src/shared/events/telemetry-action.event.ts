import { TelemetryActionData } from '../data/common.data';

export class DataActionEvent {
  constructor(public readonly tlActionData: TelemetryActionData) {}

  static readonly EVENT = 'telemetry.action';
}
