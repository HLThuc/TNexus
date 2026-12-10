<!-- source: src/attributes/**/*.ts | last-verified: e06950b -->

# Attributes

## Overview

The Attributes module stores and retrieves arbitrary JSON attribute values for devices across client, server, and shared scopes. It exposes authenticated, device-token transport, and internal HTTP APIs, while coordinating Redis field limits, WebSocket updates, shared-attribute MQTT publication, and rule-threshold checks.

## Public API

Exports `AttributeService`.

### Authenticated routes — JWT + device ownership + device rate-limit on every route

- `POST /api/v1/attributes/:scope/devices/:deviceId` — `AttributeController.pushAttribute` saves or updates attributes for the caller's device.
- `GET /api/v1/attributes/:scope/devices/:deviceId` — `AttributeController.getAttribute` retrieves attributes from one scope, with optional comma-separated `metricName` filtering.
- `DELETE /api/v1/attributes/:scope/devices/:deviceId` — `AttributeController.deleteAttribute` deletes named attributes.

### Transport routes — device-token auth + IP rate-limit + per-device rate-limit, no JWT

The device token in the path is the credential. Authentication failure raises the caller's IP punishment counter before returning `404`.

- `POST /api/v1/transport/:deviceToken/attributes/:scope` — `AttributeTransportController.setTelemetry` saves attributes resolved from the device token.
- `GET /api/v1/transport/:deviceToken/attributes/:scope` — `AttributeTransportController.getTelemetry` retrieves attributes resolved from the device token.
- `GET /api/v1/transport/:deviceToken/attributes/:scope/:metricName/value` — `AttributeTransportController.getTelemetryValue` retrieves one metric value or throws `404` when missing.

### Internal route — no authentication guard, excluded from Swagger

- `POST /internal/attributes/:scope/devices/:deviceId` — `AttributeInternalController.pushAttribute` saves attributes without a JWT or ownership guard. Intended for Docker-network service access.

### DTOs

`SaveAttributeDto`, `GetAttributeDto`, `DeleteAttributeDto`, and `GetSetAttDto` validate attribute request bodies, filters, and route parameters.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Redis](./Redis.md), [Rules](./Rules.md), [Users](./Users.md).
- **External**: PostgreSQL/TypeORM, Redis, MQTT event publication, Nest Swagger, Passport JWT, and class-validator.
- **Injected providers**: `DeviceService`, `DataSource`, `Attribute` repository, `RuleService`, `EventEmitter2`, and `RedisService`.

## Data Model

- `Attribute` owns the PostgreSQL `attributes` entity, with composite identity across `deviceId`, `scope`, and `key`.
- Supported scopes are `CLIENT`, `SERVER`, and `SHARED`. Values can be any JSON-compatible value (string, number, boolean, object, array, or `null`). Each row tracks `valueType`, `createdAt`, `updatedAt`, and `deletedAt`.
- Redis field-limit state is stored in a hash keyed by device and scope, with a fixed 3600-second cache TTL.
- Scope changes may publish a WebSocket update with `UPDATE` or `DELETE` action, scope, device ID, data, and timestamp.
- `SHARED` scope changes additionally publish an MQTT update.

## Environment Variables

_None._

## Gotchas

- The per-device, per-scope field limit is fixed at 30 and is not read from an environment variable.
- Authenticated saves throw `400` when the field limit is exceeded; transport and internal saves silently return without writing.
- Cache misses query existing and soft-deleted attribute rows with `withDeleted()` while a distributed single-flight lock initializes the Redis hash.
- Field-limit checks retry the cache initialization path at most three times, then throw a field-limit failure.
- Database transaction failures delete the field-limit cache entry and return `502` with the save failure message.
- Attribute saves publish a WebSocket update after persistence; only the `SHARED` scope also publishes an MQTT update.
- Rule-threshold processing errors are logged and do not fail the attribute save.
- Deletes require `metricName`, only select keys updated before the current database timestamp, and delete the Redis field-limit cache after a successful physical delete.
- Transport authentication failure raises the IP punishment counter, logs the missing IP, and throws `DEVICE_TOKEN_NOT_FOUND`.

## File Map

- `src/attributes/attribute.module.ts` — registers entities, controllers, providers, and module imports.
- `src/attributes/attribute.controller.ts` — exposes authenticated attribute CRUD routes.
- `src/attributes/attribute.internal.controller.ts` — exposes the internal attribute-save route.
- `src/attributes/attribute-transport.controller.ts` — exposes device-token attribute transport routes.
- `src/attributes/attribute.service.ts` — implements field limits, persistence, retrieval, deletion, WebSocket, MQTT, and threshold behavior.
- `src/attributes/constants/attribute.data.ts` — defines attribute scopes and public data types.
- `src/attributes/dto/attribute.dto.ts` — validates save bodies, metric filters, and route scope parameters.
- `src/attributes/entities/attribute.entity.ts` — defines the `attributes` TypeORM entity.
- `src/attributes/attribute.service.spec.ts` — unit tests field limits and attribute operations.
- `src/attributes/dto/attribute.dto.spec.ts` — unit tests attribute DTO validation.

## Open Questions

None.
