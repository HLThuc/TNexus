import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { Device } from '@/devices/entities/device.entity';
import { RuleService } from '@/rules/rule.service';
import { CompareOperatorEnum } from '@/shared/data/common.enum';
import { TelemetryActionEvent } from '@/shared/events/telemetry-action.event';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { AttributeData, AttributeScopeEnum, AttributeTypeEnum, SaveAttributeType } from './constants/attribute.data';
import { DeleteAttributeDto, GetAttributeDto } from './dto/attribute.dto';
import { Attribute } from './entities/attribute.entity';
import { SharedAttributeUpdateEvent } from './events/shared-attribute-update.event';

@Injectable()
export class AttributeService {
  private logger = new Logger(AttributeService.name);
  constructor(
    private readonly deviceService: DeviceService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Attribute)
    private readonly attributeRepository: Repository<Attribute>,
    private readonly ruleService: RuleService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * analize and return type of input attribute value
   * @param value input value
   * @returns AttributeTypeEnum enum
   */
  private getValueType(value: any): AttributeTypeEnum {
    const valueType = typeof value;
    if (valueType === 'number') {
      if (Number.isInteger(value)) {
        return AttributeTypeEnum.INT;
      } else {
        return AttributeTypeEnum.DOUBLE;
      }
    } else if (valueType === 'boolean') {
      return AttributeTypeEnum.BOOLEAN;
    } else if (valueType === 'string') {
      return AttributeTypeEnum.STRING;
    } else if (valueType === 'object') {
      return AttributeTypeEnum.JSON;
    }
    throw new InternalServerErrorException(`invalid attribute type: ${valueType}`);
  }

  async saveAttribute(payload: SaveAttributeType, currentUser?: JwtPayload): Promise<void> {
    let device: Device;
    if (currentUser) {
      device = await this.deviceService.validateDeviceOwnership(payload.deviceId, currentUser);
    } else {
      device = await this.deviceService.validateAndGetDevice(payload.deviceId);
    }
    const { data, deviceId, scope } = payload;
    const records: Partial<Attribute>[] = [];
    for (const [key, value] of Object.entries(data)) {
      const dataType = this.getValueType(value);
      const newData = this.attributeRepository.create({
        deviceId: deviceId,
        scope: scope,
        key: key,
        valueType: dataType,
        value: value,
      });
      records.push(newData);
    }
    if (!records.length) return;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(Attribute, records);
    });
    this.eventEmitter.emit(
      TelemetryActionEvent.EVENT,
      new TelemetryActionEvent({
        deviceId,
        scope,
        action: 'UPDATE',
        data,
        timestamp: new Date().getTime(),
      }),
    );
    if (scope === AttributeScopeEnum.SHARED) {
      this.eventEmitter.emit(
        SharedAttributeUpdateEvent.EVENT,
        new SharedAttributeUpdateEvent({
          deviceToken: device.token,
          data,
        }),
      );
    }
    for (const [key, value] of Object.entries(data)) {
      try {
        await this.ruleService.checkThresholdAndProcess(payload.deviceId, payload.scope, key, value);
      } catch (err) {
        this.logger.error(`check threshold attribute error: ${err}`);
      }
    }
  }

  async getAttribute(query: GetAttributeDto, currentUser: JwtPayload, deviceId: string): Promise<AttributeData> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.metricName || [];
    const result = await this.attributeRepository.find({
      where: {
        deviceId: deviceId,
        scope: query.scope,
        ...(keys.length && { key: In(keys) }),
      },
    });
    if (!result) return {};
    return result.reduce((acc, item) => {
      acc[item.key] = {
        value: item.value,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
      return acc;
    }, {} as AttributeData);
  }

  async deleteAttribute(query: DeleteAttributeDto, currentUser: JwtPayload, deviceId: string): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.metricName;
    const scope = query.scope;
    const filterdKeys = await this.attributeRepository
      .createQueryBuilder('at')
      .select('at.key', 'key')
      .where('at.deviceId = :deviceId', { deviceId })
      .andWhere('at.scope = :scope', { scope })
      .andWhere('at.key IN (:...keys)', { keys })
      .getRawMany<{ key: string }>();
    if (!filterdKeys.length) return false;
    const existingKeys = filterdKeys.map((item) => item.key);
    const res = await this.attributeRepository.delete({
      deviceId: deviceId,
      scope: query.scope,
      key: In(existingKeys),
    });
    if (res.affected !== 0) {
      this.eventEmitter.emit(
        TelemetryActionEvent.EVENT,
        new TelemetryActionEvent({
          deviceId,
          scope,
          action: 'DELETE',
          data: existingKeys,
          timestamp: new Date().getTime(),
        }),
      );
      await this.ruleService.checkDeleteThreshold(deviceId, query.scope, keys);
      return true;
    }
    return false;
  }

  /**
   * Checks whether the current value of an attribute meets a specified threshold condition.
   *
   * @param deviceId - The ID of the device to which the attribute belongs.
   * @param scope - The scope of the attribute (e.g., 'CLIENT', 'SERVER').
   * @param key - The unique identifier for the attribute within the given scope.
   * @param operator - The comparison operator used to evaluate the threshold condition.
   * @param value - The value against which the current attribute value is compared.
   *
   * @returns A boolean indicating whether the attribute's current value satisfies the specified threshold.
   */
  async compareWithValue(
    deviceId: string,
    scope: AttributeScopeEnum,
    key: string,
    operator: CompareOperatorEnum,
    value: any,
  ): Promise<boolean> {
    const attributeData = await this.attributeRepository.findOne({
      where: {
        deviceId,
        scope,
        key,
      },
    });
    if (!attributeData) {
      return false;
    }
    return compareTelemetryData(attributeData.value, value, operator);
  }
}
