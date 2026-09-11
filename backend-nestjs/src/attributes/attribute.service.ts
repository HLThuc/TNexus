import { DeviceService } from '@/devices/device.service';
import { RuleService } from '@/rules/rule.service';
import { MetricDataType } from '@/shared/data/common.data';
import { CompareOperatorEnum } from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { AttributeData, AttributeScopeEnum, AttributeTypeEnum } from './constants/attribute.data';
import { DeleteAttributeDto, GetAttributeDto, SaveAttributeDto } from './dto/attribute.dto';
import { Attribute } from './entities/attribute.entity';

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

  async saveAttribute(payload: SaveAttributeDto, currentUser: CurrentUserDto): Promise<void> {
    await this.deviceService.validateDeviceOwnership(payload.deviceId, currentUser);
    const rawData = payload.data;
    const records: Partial<Attribute>[] = [];
    for (const [key, value] of Object.entries(rawData)) {
      const dataType = this.getValueType(value);
      const newData = this.attributeRepository.create({
        deviceId: payload.deviceId,
        scope: payload.scope,
        key: key,
        valueType: dataType,
        value: value as MetricDataType,
      });
      records.push(newData);
    }
    if (!records.length) return;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(Attribute, records);
    });
    for (const [key, value] of Object.entries(rawData)) {
      try {
        await this.ruleService.checkHandleThreshold(payload.deviceId, payload.scope, key, value);
      } catch (err) {
        this.logger.error(`check threshold attribute error: ${err}`);
      }
    }
  }

  async getAttribute(query: GetAttributeDto, currentUser: CurrentUserDto, deviceId: string): Promise<AttributeData> {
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

  async deleteAttribute(query: DeleteAttributeDto, currentUser: CurrentUserDto, deviceId: string): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.metricName || [];
    const res = await this.attributeRepository.delete({
      deviceId: deviceId,
      scope: query.scope,
      ...(keys.length && { key: In(keys) }),
    });
    if (res.affected !== 0) {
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
  async checkThreshold(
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

  async saveSingleData(deviceId: string, scope: AttributeScopeEnum, key: string, value: MetricDataType): Promise<void> {
    const valueType = this.getValueType(value);
    await this.attributeRepository.save({
      deviceId,
      scope,
      key,
      valueType,
      value,
    });
  }
}
