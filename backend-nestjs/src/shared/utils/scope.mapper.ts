import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { InternalServerErrorException } from '@nestjs/common';
import { ExceptionMessages } from '../data/common.constant';
import { TelemetryScopeEnum } from '../data/common.enum';

export function telemetryToAttributeScope(telemetryScope: TelemetryScopeEnum): AttributeScopeEnum {
  if (telemetryScope === TelemetryScopeEnum.TELEMETRY) {
    throw new InternalServerErrorException(ExceptionMessages.SCOPE_MISSING_TELEMETRY);
  }
  return AttributeScopeEnum[telemetryScope];
}
