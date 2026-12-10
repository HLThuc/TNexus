<!-- source: src/worker/tasks/**/*.ts | last-verified: e06950b -->

# Worker Tasks

## Overview

The Worker Tasks submodule performs scheduled telemetry flushing and database cleanup. It subscribes to forced telemetry flush signals, drains Redis telemetry buffers, writes batched rows to PostgreSQL, and hard-deletes old soft-deleted or aged records.

## Public API

This submodule has no HTTP routes. It provides scheduled and Redis-triggered background operations.

## Dependencies

- **Internal**: [Telemetry](./Telemetry.md), [Redis](./Redis.md), [Users](./Users.md), [Devices](./Devices.md), [Attributes](./Attributes.md), [Events](./Events.md), and [Rules](./Rules.md).
- **External**: PostgreSQL/TypeORM, Redis, and Nest schedules.
- **Injected providers**: `FlushTelemetryCron`, `CleanDatabaseCron`, and TypeORM repositories for telemetry and cleanup entities.

## Data Model

- Telemetry buffers are Redis hashes referenced by a telemetry queue list.
- PostgreSQL stores batched telemetry history and latest-device-metric values.
- Cleanup targets soft-deleted latest-metric, user, device, and attribute rows plus old event rows.
- Cleanup uses time thresholds measured from the scheduled run time.

## Environment Variables

| Name                           | Required | Default | Purpose                                                       |
| ------------------------------ | -------- | ------- | ------------------------------------------------------------- |
| `TELEMETRY_BATCH_SIZE`         | no       | `500`   | Number of queued telemetry records processed per flush cycle. |
| `TELEMETRY_FLUSH_INTERVAL_SEC` | no       | `30`    | Scheduled flush interval.                                     |
| `TELEMETRY_FLUSH_RETRY_TIME`   | no       | `3`     | Database flush attempts.                                      |

## Gotchas

- Telemetry flushing runs on a schedule and also when a Redis flush signal is received.
- Concurrent flush processing is guarded by an in-process flag.
- Buffered records are validated, parsed, deduplicated, split into history/latest rows, and deleted from Redis after processing.
- Records deleted before their telemetry timestamp are filtered out.
- Database failures may retry, but the worker may still delete field-limit caches and eventually drop exhausted buffered records.
- The flush retry setting is normalized so that at least one attempt is used.
- Database cleanup runs daily at 03:00.
- Event cleanup processes old events in bounded batches; the other cleanup operations hard-delete records older than their entity-specific retention threshold.

## File Map

- `src/worker/tasks/task.worker.module.ts` — registers cleanup and telemetry-flush providers with TypeORM and Redis.
- `src/worker/tasks/flush-telemetry.cron.ts` — drains Redis telemetry, flushes PostgreSQL, and handles retries/deletion.
- `src/worker/tasks/clean-database.cron.ts` — hard-deletes aged soft-deleted records and old events.

## Open Questions

None.
