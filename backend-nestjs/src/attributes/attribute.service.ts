import { DeviceService } from '@/devices/device.service';
import { MetricDataType } from '@/shared/data/common.data';
import { CurrentUserDto } from '@/users/user.dto';
import { UserService } from '@/users/user.service';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { AttributeData, AttributeTypeEnum } from './attribute.data';
import {
  DeleteAttributeDto,
  GetAttributeDto,
  SaveAttributeDto,
} from './attribute.dto';
import { Attribute } from './entities/attribute.entity';

@Injectable()
export class AttributeService {
  constructor(
    private userService: UserService,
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

  private processAttributeRawData(
    type: AttributeTypeEnum,
    rawData: MetricDataType,
  ): MetricDataType {
    if (type === AttributeTypeEnum.INT) return Number(rawData);
    else if (type === AttributeTypeEnum.DOUBLE) return rawData;
    else if (type === AttributeTypeEnum.STRING) return rawData;
    else if (type === AttributeTypeEnum.BOOLEAN) return rawData;
    else if (type === AttributeTypeEnum.JSON) return rawData;
    const valString =
      typeof rawData === 'object' && rawData !== null
        ? JSON.stringify(rawData)
        : String(rawData);
    throw new InternalServerErrorException(
      `invalid attribute type: ${valString}`,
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
        value: this.processAttributeRawData(item.valueType, item.value),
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
}
