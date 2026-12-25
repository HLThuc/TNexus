import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceData } from '@/devices/constants/device.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { AttributeScopeToWsChanel, TelemetryActionData } from '@/shared/data/common.data';
import { CompareOperatorEnum } from '@/shared/data/common.enum';
import { getDataType } from '@/shared/utils/common.util';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { singleFlightLock } from '@/shared/utils/distributed-lock.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { publishWebsocketMessage } from '@/shared/utils/websocket.ultil';
import { WebsocketPayload } from '@/worker/websockets/constants/websocket.data';
import { BadGatewayException, BadRequestException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { AttributeData, AttributeScopeEnum, SaveAttributeType } from './constants/attribute.data';
import { DeleteAttributeDto } from './dto/attribute.dto';
import { Attribute } from './entities/attribute.entity';

@Injectable()
export class AttributeService implements OnApplicationBootstrap {
  private logger = new Logger(AttributeService.name);
  private readonly maxFieldNumber = 30;
  private readonly cacheFieldTimeout = 3600;

  /**
   * Redis Lua script for checking field limits in telemetry storage.
   * This script ensures that the number of fields in a device's telemetry scope
   * doesn't exceed the maximum allowed (maxFieldNumber).
   *
   * The script:
   * 1. Checks if there are already more than maxFieldNumber fields cached
   * 2. If not, checks whether adding new fields would exceed the limit
   * 3. Updates Redis hash with new fields if within limits
   * 4. Returns status codes:
   *    - 0: Would exceed field limit
   *    - 1: Successfully added fields (or already existed)
   *    - 2: No existing data, need to initialize from DB
   */
  private readonly luaCheckLimit = `
    local hkey = KEYS[1]
    local limit = ${this.maxFieldNumber}

    local currentCount = redis.call('HLEN', hkey)

    if currentCount == 0 then return 2 end
    if currentCount > limit then return 0 end

    local newKeysCount = 0
    local keysToAdd = {hkey}

    local seen = {}

    for i = 1, #ARGV do
        local field = ARGV[i]

        if not seen[field] then
            seen[field] = true

            if redis.call('HEXISTS', hkey, field) == 0 then
                newKeysCount = newKeysCount + 1

                if currentCount + newKeysCount > limit then
                    return 0
                end

                table.insert(keysToAdd, field)
                table.insert(keysToAdd, '1')
            end
        end
    end

    if #keysToAdd > 1 then
        redis.call('HSET', unpack(keysToAdd))
    end

    return 1
  `;

  constructor(
    private readonly deviceService: DeviceService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Attribute)
    private readonly attributeRepository: Repository<Attribute>,
    private readonly ruleService: RuleService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
  ) {}

  onApplicationBootstrap() {
    this.redisService.redisClient.defineCommand('checkTelemetryLimit', { lua: this.luaCheckLimit, numberOfKeys: 1 });
  }

  /**
   * Checks if adding new attributes would exceed the maximum allowed fields.
   * Uses a Redis-based distributed lock to handle concurrent access safely.
   *
   * @param deviceId - The device ID
   * @param scope - The attribute scope (CLIENT, SERVER, etc.)
   * @param payload - The attribute data being saved
   * @returns boolean indicating if the operation is allowed
   */
  async checkFieldLimitNumber(
    deviceId: string,
    scope: AttributeScopeEnum,
    payload: SaveAttributeType,
  ): Promise<boolean> {
    for (let i = 0; i < 3; ++i) {
      const { data } = payload;
      const hashKey = RedisKey.attributeLimit(deviceId, scope);
      const redisClient = this.redisService.redisClient;
      const newMetricNames = Object.keys(data);
      const cachedStatus = await this.redisService.redisClient.checkTelemetryLimit(hashKey, ...newMetricNames);
      if (cachedStatus === 2) {
        let isProducer = false;
        const result = await singleFlightLock<boolean>(this.redisService, hashKey, async () => {
          isProducer = true;
          const metricNames = await this.attributeRepository
            .createQueryBuilder('att')
            .select('att.key', 'key')
            .where('att.device_id = :deviceId', { deviceId })
            .andWhere('att.scope = :scope', { scope })
            .withDeleted()
            .getRawMany<{ key: string }>();
          const metricNameMap: Record<string, string> = {};
          metricNames.forEach((item) => {
            metricNameMap[item.key] = '1';
          });
          const metricNameMapAfter = { ...metricNameMap };
          for (const key of newMetricNames) {
            metricNameMapAfter[key] = '1';
          }
          const redisPipeline = redisClient.pipeline();
          if (Object.keys(metricNameMapAfter).length <= this.maxFieldNumber) {
            redisPipeline.hset(hashKey, metricNameMapAfter);
            redisPipeline.expire(hashKey, this.cacheFieldTimeout);
            await redisPipeline.exec();
            return true;
          } else {
            redisPipeline.hset(hashKey, metricNameMap);
            redisPipeline.expire(hashKey, this.cacheFieldTimeout);
            await redisPipeline.exec();
            return false;
          }
        });
        if (isProducer && result.status === 'ok' && result.data !== undefined) return result.data;
        else continue;
      }
      return cachedStatus === 1;
    }
    throw new BadRequestException(ExceptionMessages.CHECK_FIELD_LIMIT_FAILED);
  }

  /**
   * Saves attributes to database with transaction support.
   * Also handles:
   * - Websocket notifications for real-time updates
   * - MQTT publishing for shared attributes  
   * - Rule engine threshold checking
   */
  async saveAttribute(
    deviceId: string,
    scope: AttributeScopeEnum,
    payload: SaveAttributeType,
    currentUser?: JwtPayload,
  ): Promise<void> {
    let device: DeviceData;
    if (currentUser) {
      device = await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    } else {
      device = await this.deviceService.validateAndGetDevice(deviceId);
    }
    const canSave = await this.checkFieldLimitNumber(deviceId, scope, payload);
    if (!canSave) {
      if (currentUser) {
        throw new BadRequestException(
          ExceptionMessages.MAX_FIELD_NUMBER.replace('{scope}', scope).replace('{max}', String(this.maxFieldNumber)),
        );
      }
      return;
    }
    const { data } = payload;
    const dataPairs = Object.entries(data);
    const now = new Date();
    if (!dataPairs.length) return;
    try {
      await this.dataSource.transaction(async (manager) => {
        await manager
          .createQueryBuilder()
          .insert()
          .into(Attribute)
          .values(
            dataPairs.map(([key, value]) => {
              const valueType = getDataType(value);
              return {
                deviceId,
                scope,
                key,
                valueType,
                value,
                updatedAt: now,
              };
            }),
          )
          .orUpdate(['value_type', 'value', 'updated_at'], ['device_id', 'scope', 'key'], {
            overwriteCondition: {
              where: `
                attributes.updated_at IS NULL OR (
                  EXCLUDED.updated_at > attributes.updated_at 
                  AND (
                    attributes.deleted_at IS NULL 
                    OR EXCLUDED.updated_at > attributes.deleted_at
                  )
                )`,
            },
          })
          .execute();
      });
    } catch (err) {
      await this.redisService.del(RedisKey.attributeLimit(deviceId, scope));
      throw new BadGatewayException(ExceptionMessages.SAVE_ATTRIBUTE_FAILED.replace('{err}', String(err)));
    }
    const wsData: TelemetryActionData = {
      deviceId,
      scope,
      action: 'UPDATE',
      data,
      timestamp: new Date().getTime(),
    };
    const owners = await this.deviceService.getDeviceOwners(deviceId);
    const wsMessage: WebsocketPayload = {
      topics: owners,
      payload: wsData,
    };
    // Publish websocket message to notify real-time updates
    await publishWebsocketMessage(this.redisService, AttributeScopeToWsChanel[scope], wsMessage);
    if (scope === AttributeScopeEnum.SHARED) {
      // Send MQTT update for shared attributes
      MqttPublish.updateSharedAttributes(this.eventEmitter, device.token, data);
    }
    // Check threshold rules for each attribute being saved
    for (const [key, value] of dataPairs) {
      try {
        await this.ruleService.checkThresholdAndProcess(deviceId, scope, key, value);
      } catch (err) {
        this.logger.error(`check threshold attribute error: ${err}`);
      }
    }
  }

  /**
   * Retrieves attributes for a device with optional filtering by metric names.
   */
  async getAttribute(
    deviceId: string,
    metricNames: string[],
    scope: AttributeScopeEnum,
    currentUser?: JwtPayload,
  ): Promise<AttributeData> {
    if (currentUser) await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const result = await this.attributeRepository.find({
      where: {
        deviceId: deviceId,
        scope,
        ...(metricNames.length && { key: In(metricNames) }),
      },
    });
    if (!result) return {};
    const initData: AttributeData = {};
    return result.reduce((acc, item) => {
      acc[item.key] = {
        value: item.value,
        timestamp: (item.updatedAt || item.createdAt).getTime(),
      };
      return acc;
    }, initData);
  }

  /**
   * Deletes attributes from database and sends notifications.
   */
  async deleteAttribute(
    query: DeleteAttributeDto,
    currentUser: JwtPayload,
    deviceId: string,
    scope: AttributeScopeEnum,
  ): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const keys = query.metricName;
    const filterdKeys = await this.attributeRepository
      .createQueryBuilder('at')
      .select('at.key', 'key')
      .where('at.deviceId = :deviceId', { deviceId })
      .andWhere('at.scope = :scope', { scope })
      .andWhere('at.key IN (:...keys)', { keys })
      .andWhere('at.updated_at < NOW()')
      .getRawMany<{ key: string }>();
    if (!filterdKeys.length) return false;
    const existingKeys = filterdKeys.map((item) => item.key);
    const res = await this.attributeRepository.delete({
      deviceId: deviceId,
      scope,
      key: In(existingKeys),
    });
    if (res.affected !== 0) {
      const wsData: TelemetryActionData = {
        deviceId,
        scope,
        action: 'DELETE',
        data: existingKeys,
        timestamp: new Date().getTime(),
      };
      const owners = await this.deviceService.getDeviceOwners(deviceId);
      const wsMessage: WebsocketPayload = {
        topics: owners,
        payload: wsData,
      };
      // Publish websocket message to notify real-time updates
      await publishWebsocketMessage(this.redisService, AttributeScopeToWsChanel[scope], wsMessage);
      // Check and process threshold rules for deleted attributes
      await this.ruleService.checkDeleteThreshold(deviceId, scope, keys);
      await this.redisService.del(RedisKey.attributeLimit(deviceId, scope));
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
