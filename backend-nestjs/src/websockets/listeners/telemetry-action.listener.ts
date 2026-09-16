import { TelemetryActionEvent } from '@/shared/events/telemetry-action.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { TelemetryGateway } from '../telemetry/telemetry.gateway';

@Injectable()
export class TelemetryActionListener {
  constructor(private readonly telemetryGateway: TelemetryGateway) {}

  @OnEvent(TelemetryActionEvent.EVENT)
  telemetryActionEvent(event: TelemetryActionEvent) {
    this.telemetryGateway.broadcast(event.tlActionData);
  }
}
