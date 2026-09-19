import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { DataActionEvent } from '@/shared/events/telemetry-action.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ClientAttributeGateway } from '../gateway/client-attribute.gateway';
import { ServerAttributeGateway } from '../gateway/server-attribute.gateway';
import { SharedAttributeGateway } from '../gateway/shared-attribute.gateway';
import { TelemetryGateway } from '../gateway/telemetry.gateway';

@Injectable()
export class DataActionListener {
  constructor(
    private readonly telemetryGateway: TelemetryGateway,
    private readonly clientAtGateway: ClientAttributeGateway,
    private readonly sharedAtGateway: SharedAttributeGateway,
    private readonly serverAtGateway: ServerAttributeGateway,
  ) {}

  @OnEvent(DataActionEvent.EVENT)
  telemetryActionEvent(event: DataActionEvent) {
    if (event.tlActionData.scope === TelemetryScopeEnum.TELEMETRY) {
      this.telemetryGateway.broadcast(event.tlActionData);
    } else if (event.tlActionData.scope === AttributeScopeEnum.CLIENT) {
      this.clientAtGateway.broadcast(event.tlActionData);
    } else if (event.tlActionData.scope === AttributeScopeEnum.SHARED) {
      this.sharedAtGateway.broadcast(event.tlActionData);
    } else if (event.tlActionData.scope === AttributeScopeEnum.SERVER) {
      this.serverAtGateway.broadcast(event.tlActionData);
    }
  }
}
