<!-- source: src/worker/devices/**/*.ts | last-verified: e06950b -->

# Worker Device

## Overview

The Worker Device submodule coordinates delayed device status checks and online/offline job lifecycle in BullMQ.

## Public API

This submodule has no HTTP routes. It is invoked by MQTT device status notifications and common queue workers.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Attributes](./Attributes.md), [Queue](./Queue.md), and [Redis](./Redis.md).
- **External**: BullMQ and Redis.
- **Injected providers**: `DeviceWorkerService`, `AttributeWorkerService`, `RedisService`, and `EventEmitter2`.

## Data Model

- Status jobs use a stable per-device job ID.
- Offline jobs carry the latest device data and a calculated delayed execution time.
- Device status interval is sourced from the device's server attribute and cached briefly in Redis.

## Environment Variables

_No device-worker-specific environment variables are read in this submodule._

## Gotchas

- Offline status notifications create delayed jobs that verify whether the device remains offline.
- Online status notifications remove existing offline status-check jobs and prevent a new online status job from being created.
- The status interval server attribute overrides the default interval when it is a positive number.
- The Redis status-interval cache prevents repeated attribute reads for recent status changes.
- Existing offline jobs are not duplicated while they already represent an offline state.

## File Map

- `src/worker/devices/device.worker.module.ts` — registers device worker dependencies and attribute access.
- `src/worker/devices/device.worker.service.ts` — creates, replaces, or removes device status BullMQ jobs.

## Open Questions

None.
