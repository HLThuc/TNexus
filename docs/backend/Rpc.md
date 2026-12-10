<!-- source: src/rpc/**/*.ts | last-verified: daf00e7 -->

# Rpc

## Overview

The Rpc module sends one-way and two-way remote procedure calls to devices over MQTT and supports persistent requests for offline delivery. It validates device ownership, tracks pending in-process calls, stores persistent request state in PostgreSQL and Redis, and exposes notification APIs for listing, retrieving, and deleting persistent requests.

## Public API

Exports `RpcService`.

- `POST /api/v1/rpc/oneway/devices/:deviceId` — `RpcController.sendRpcRequest` sends or queues a one-way RPC request.
- `POST /api/v1/rpc/twoway/devices/:deviceId` — `RpcController.sendTwowayRpcRequest` sends a request that waits for a response or queues a persistent response call.
- `GET /api/v1/rpc/persistent/devices/:deviceId` — `RpcController.getRpcPersistentByDeviceId` lists persistent requests for a device with pagination.
- `GET /api/v1/rpc/persistent/:persistentId` — `RpcController.getRpcPersistentById` retrieves one persistent request by UUID.
- `DELETE /api/v1/rpc/persistent/:persistentId` — `RpcController.deleteRpcPersistent` deletes one persistent request.

All RPC controller routes require JWT authentication and user rate-limit protection. Device-scoped send and list routes additionally use device ownership and per-device rate-limit guards.

### DTOs

`RpcRequestDto` validates timeout, persistence, and request JSON data. Persistent route IDs are UUID-validated, while device IDs use the shared numeric ID DTO.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Redis](./Redis.md), [Mqtt](./Mqtt.md), [Worker](./Worker.md).
- **External**: PostgreSQL/TypeORM, Redis, MQTT event publication, Nest Config, class-validator, and Nest Swagger.
- **Injected providers**: `ConfigService`, `EventEmitter2`, `DeviceService`, `RedisService`, `RpcPersistent` repository, and `DataSource`.

## Data Model

- `RpcPersistent` owns the PostgreSQL `rpc_persistent` entity, including UUID ID, device ID, status, two-way mode, expiry, timeout, request, response, timestamps, and device relation.
- RPC statuses are `QUEUED`, `PROCESSING`, `SUCCESSFUL`, `FAILED`, and `EXPIRED`.
- Non-persistent two-way calls are tracked in memory while awaiting a response.
- Persistent two-way call IDs are stored as Redis hash fields during their configured lifetime so MQTT response workers can recognize them.
- Redis command keys and shared MQTT/RPC utility behavior are also used by workers that process persistent responses.

## Environment Variables

| Name                        | Required | Default | Purpose                                    |
| --------------------------- | -------- | ------- | ------------------------------------------ |
| `RPC_PERSISTENT_MAX_QUEUED` | no       | `5`     | Maximum queued persistent RPCs per device. |

## Gotchas

- Persistent requests are queued only when the target device is offline; online devices create a persisted record and can also publish immediately for two-way calls.
- Persistent queue limits apply only to unexpired rows already in `QUEUED` state and are enforced with a PostgreSQL advisory lock keyed by device ID.
- Persistent one-way requests are stored and assigned an ID but are not immediately published.
- Persistent two-way requests use the PostgreSQL persistent UUID as the MQTT RPC ID.
- Non-persistent two-way calls remain pending in memory and time out at the smaller of the configured timeout and the fixed maximum timeout.
- RPC timeout values must remain within the DTO's supported numeric range.
- Persistent response Redis fields are removed by the Redis get-and-delete operation when identified by a worker.
- Persistent list and detail reads calculate expiry-derived status in memory but do not save that calculated status back to PostgreSQL.
- Persistent detail lookup requires a valid UUID and returns not-found for an unknown persistent ID.
- Deleting an unknown persistent ID returns `success: false` rather than raising a not-found exception.

## File Map

- `src/rpc/rpc.module.ts` — registers the RPC controller, service, persistent entity, and Redis/device dependencies.
- `src/rpc/rpc.controller.ts` — exposes one-way, two-way, persistent list/detail, and delete routes.
- `src/rpc/rpc.service.ts` — sends RPC calls, tracks pending calls, manages persistent queue limits, and reads or deletes persistent records.
- `src/rpc/constants/rpc.data.ts` — defines pending-request, persistent-status, and persistent-response types.
- `src/rpc/dto/rpc.dto.ts` — validates RPC timeout, persistence, and JSON request data.
- `src/rpc/entities/rpc-persistent.entity.ts` — defines the `rpc_persistent` PostgreSQL entity.

## Open Questions

_None._
