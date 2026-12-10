<!-- source: src/worker/rpc/**/*.ts | last-verified: e06950b -->

# Worker RPC

## Overview

The Worker RPC submodule processes persistent RPC responses and sends the next queued persistent RPC to an online device through MQTT.

## Public API

This submodule has no HTTP controller of its own. It is invoked by MQTT message handling and BullMQ common jobs.

## Dependencies

- **Internal**: [Rpc](./Rpc.md), [Devices](./Devices.md), [Mqtt](./Mqtt.md), [Queue](./Queue.md), and [Redis](./Redis.md).
- **External**: PostgreSQL/TypeORM and MQTT.
- **Injected providers**: `RpcWorkerService`, persistent-RPC repository, `DeviceService`, and `EventEmitter2`.

## Data Model

- Persistent RPC records track request, response, status, processing state, and expiration.
- Processing takes one queued record atomically with row locking and skip-lock behavior.
- Responses must be JSON-compatible nullable data and are stored in the persistent-RPC entity.

## Environment Variables

_No RPC-worker-specific environment variables are read in this submodule._

## Gotchas

- Incoming persistent-RPC responses must reference a processing record that has not expired.
- Valid responses change status to successful and save the response before scheduling the next queued RPC.
- Device online status is checked again before the next persistent RPC is queued for delivery.
- Offline devices do not trigger persistent-RPC delivery.
- MQTT delivery chooses one-way or two-way persistent-RPC topic behavior through shared MQTT publication utilities.

## File Map

- `src/worker/rpc/rpc.worker.module.ts` — registers persistent-RPC repository and exports `RpcWorkerService`.
- `src/worker/rpc/rpc.worker.service.ts` — processes MQTT responses and sends the next queued request.

## Open Questions

None.
