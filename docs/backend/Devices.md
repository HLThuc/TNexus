<!-- source: src/devices/**/*.ts | last-verified: b52babb -->

# Devices

## Overview

The Devices module owns device creation and lifecycle management for users and their managed accounts. It exposes JWT-authenticated CRUD APIs, applies role-aware ownership rules, caches device data in Redis, and resolves real-time MQTT online/offline status. It also provides shared device lookup and ownership helpers used by other modules.

## Public API

Exports `DeviceService`.

- `POST /api/v1/devices` — `DeviceController.createDevice` creates a device for a supplied user or the current user.
- `GET /api/v1/devices` — `DeviceController.getDevice` lists devices with pagination and optional user filtering.
- `GET /api/v1/devices/:id` — `DeviceController.getDeviceById` retrieves a device, its owner, and MQTT status.
- `PATCH /api/v1/devices/:id` — `DeviceController.updateDevice` updates a device name or owner.
- `DELETE /api/v1/devices/:id` — `DeviceController.deleteDevice` soft-deletes a device.

The controller routes require JWT authentication and user rate-limit protection. Device ownership is enforced through `DeviceService` and `DeviceOwnerShipGuard`; super admins and admins receive role-specific management behavior.

### DTOs

`CreateDeviceDto`, `UpdateDeviceDto`, `GetDevicePagiDto`, and `DeviceDataDto` validate device names, owners, pagination, route IDs, and returned device data.

## Dependencies

- **Internal**: [Users](./Users.md), [Redis](./Redis.md), [Auth](./Auth.md).
- **External**: PostgreSQL/TypeORM, Redis, MQTT event publication, Nest Config, and Nest Swagger.
- **Injected providers**: `Device` repository, `UserService`, `RedisService`, `EventEmitter2`, `ConfigService`, and `DataSource`.

## Data Model

- `Device` owns the PostgreSQL `devices` entity, including ID, owner ID, name, unique token, status, timestamps, soft deletion, and relations to users and other domain entities.
- Device status values are `offline` and `online`.
- Redis stores device hashes by ID and token mappings, plus cached direct-owner device-ID lists.
- `DeviceStatusRq` tracks pending MQTT status requests and `DeviceStatusRp` maps device tokens to online state.
- Device cache entries expire after a fixed 300-second TTL; direct-owner cache entries use a fixed 3600-second TTL.

## Environment Variables

| Name                     | Required | Default | Purpose                                                       |
| ------------------------ | -------- | ------- | ------------------------------------------------------------- |
| `NORMAL_USER_MAX_DEVICE` | no       | `2`     | Maximum devices a normal user may create for its own account. |

## Gotchas

- A normal user's own-device creation limit is enforced inside a PostgreSQL transaction with an advisory lock keyed by the user ID.
- The normal-user limit applies only when a `USER` creates a device for its own ID; supplied managed-user targets follow the user-manager authorization path instead.
- Super admins can list all devices from their own no-filter request; regular and admin list results are scoped to the current user's account hierarchy.
- Normal users may only retrieve, update, or delete their own devices; admins may manage only devices owned by users whose `parentId` is the admin ID.
- Individual device lookup fetches live MQTT status, while list lookups batch status requests for the returned page.
- MQTT status requests use a bounded timeout and a rotating request ID; timeout, missing response, or invalid response handling can leave devices reported as offline.
- Device caches by ID and token are invalidated after updates and soft deletion; cache misses fall back to PostgreSQL.
- Token-cache lookup follows a Redis token-to-ID mapping and refreshes both cache keys on a successful hit.
- `getDeviceOwners` determines notification or authorization recipients from the owner's role and parent hierarchy.

## File Map

- `src/devices/device.module.ts` — registers the entity, controller, service, and Redis/User module imports.
- `src/devices/device.controller.ts` — exposes authenticated device CRUD routes.
- `src/devices/device.service.ts` — implements CRUD, authorization, Redis caching, ownership hierarchy, and MQTT status lookup.
- `src/devices/constants/device.data.ts` — defines device statuses and public service data types.
- `src/devices/dto/device.dto.ts` — validates create, update, pagination, and device data DTOs.
- `src/devices/entities/device.entity.ts` — defines the `devices` TypeORM entity and relationships.
- `src/devices/guards/device-ownership.guard.ts` — verifies direct device ownership for normal users and bypasses ownership for privileged roles.
- `src/devices/device.service.spec.ts` — unit tests device behavior.
- `src/devices/dto/device.dto.spec.ts` — unit tests device DTO validation.

## Open Questions

_None._
