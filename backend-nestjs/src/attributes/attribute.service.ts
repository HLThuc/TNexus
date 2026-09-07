import { DeviceService } from '@/devices/device.service';
import { MetricDataType } from '@/shared/data/common.data';
import { CompareOperatorEnum } from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import {
  AttributeData,
  AttributeScopeEnum,
  AttributeTypeEnum,
} from './constants/attribute.data';
import {
  DeleteAttributeDto,
  GetAttributeDto,
  SaveAttributeDto,
} from './dto/attribute.dto';
import { Attribute } from './entities/attribute.entity';

@Injectable()
export class AttributeService {
  constructor(
    private deviceService: DeviceService,
    @InjectDataSource()
    private dataSource: DataSource,
    @InjectRepository(Attribute)
    private attributeRepository: Repository<Attribute>,
  ) {}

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
    throw new InternalServerErrorException(
      `invalid attribute type: ${valueType}`,
    );
  }

  async saveAttribute(
    payload: SaveAttributeDto,
    currentUser: CurrentUserDto,
  ): Promise<void> {
    await this.deviceService.validateDeviceOwnership(
      payload.deviceId,
      currentUser,
    );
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
  }

  async getAttribute(
    query: GetAttributeDto,
    currentUser: CurrentUserDto,
    deviceId: string,
  ): Promise<AttributeData> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.key || [];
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

  async deleteAttribute(
    query: DeleteAttributeDto,
    currentUser: CurrentUserDto,
    deviceId: string,
  ): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.key || [];
    const res = await this.attributeRepository.delete({
      deviceId: deviceId,
      scope: query.scope,
      ...(keys.length && { key: In(keys) }),
    });
    if (
      res.affected !== undefined &&
      res.affected !== null &&
      res.affected > 0
    ) {
      return true;
    }
    return false;
  }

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
      throw new InternalServerErrorException(
        `threshold attribute not found: ${deviceId}-${key}`,
      );
    }
    return compareTelemetryData(attributeData.value, value, operator);
  }

  async saveSingleData(
    deviceId: string,
    scope: AttributeScopeEnum,
    key: string,
    value: MetricDataType,
  ): Promise<void> {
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
