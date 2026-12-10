<!-- source: src/telemetry/**/*.ts | last-verified: e06950b -->

# Telemetry

## Overview

The Telemetry module ingests, retrieves, caches, and deletes time-series metric data for devices across authenticated, device-token transport, and internal HTTP APIs. It buffers writes in Redis, periodically flushes them to PostgreSQL, maintains latest-metric state, publishes WebSocket updates, and invokes rule-threshold checks.

## Public API

Exports `TelemetryService`, `TelemetryBatchService`, and `DeviceLatestMetricCacheService`.

### Authenticated routes — JWT + device ownership + user/device rate limits on every route

- `POST /api/v1/telemetry/devices/:deviceId` — `TelemetryController.saveData` saves or updates telemetry metrics for the caller's device.
- `GET /api/v1/telemetry/devices/:deviceId/history` — `TelemetryController.getData` retrieves telemetry history for a time range, with optional comma-separated `metricName` filtering and ordering/limit parameters.
- `GET /api/v1/telemetry/devices/:deviceId/latest` — `TelemetryController.getlatestData` retrieves the latest values for the device, optionally filtered by metric name.
- `DELETE /api/v1/telemetry/devices/:deviceId` — `TelemetryController.deleteTelemetryData` deletes named telemetry metrics and deactivates related telemetry thresholds.

### Transport routes — device-token auth + IP/device rate limits, no JWT

The device token in the path resolves the target device. Authentication failure raises the caller's IP punishment counter before returning `404`.

- `POST /api/v1/transport/:deviceToken/telemetry` — `TelemetryTransportController.setTelemetry` saves telemetry using the device resolved from the token.
- `GET /api/v1/transport/:deviceToken/telemetry` — `TelemetryTransportController.getTelemetry` retrieves latest telemetry values for the resolved device.
- `GET /api/v1/transport/:deviceToken/telemetry/:metricName/value` — `TelemetryTransportController.getTelemetryValue` retrieves one latest metric value or throws `404` when missing.

### Internal route — no authentication guard, excluded from Swagger

- `POST /internal/telemetry/devices/:deviceId` — `TelemetryInternalController.saveData` saves telemetry without a JWT or ownership guard. Intended for Docker-network service access.

### DTOs

`SaveTelemetryDto`, `GetTelemetryDto`, `GetTelemetryHistoryDto`, `DeleteTelemetryDto`, `TelemetryHistorySingleDto`, and `TelemetryBufferDto` validate request payloads, metric filters, history ranges, ordering, limits, and Redis buffer records.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Redis](./Redis.md), [Rules](./Rules.md), [Users](./Users.md), and [Worker](./Worker.md).
- **External**: PostgreSQL/TimescaleDB/TypeORM, Redis and RediSearch, Nest Config, and class-validator.
- **Injected providers**: `DeviceService`, `RuleService`, `TelemetryBatchService`, `DeviceLatestMetricCacheService`, `RedisService`, telemetry and latest-metric repositories, `DataSource`, and `ConfigService`.

## Data Model

- `Telemetry` owns the PostgreSQL time-series entity. Its composite identity is `timestamp`, `deviceId`, and `metricName`; values are stored by type in integer, double, string, boolean, or JSON columns.
- `DeviceLatestMetric` stores the latest value for each device/metric pair. It also tracks soft deletion and a last-deletion timestamp used to exclude deleted history.
- `TelemetryBodyData` is a non-empty JSON object keyed by metric name. Metric values may be strings, numbers, booleans, JSON objects/arrays, or `null`.
- Redis contains a telemetry queue for pending records and a RediSearch index for querying buffered history by device, metric, status, and timestamp.
- Redis also stores latest-metric values in per-device hashes and per-device field-limit state in a hash used to enforce distinct metric names.
- Telemetry saves publish a WebSocket `UPDATE` event with `TELEMETRY` scope, device ID, data, and timestamp. Deletes publish a corresponding `DELETE` event containing the deleted metric names.

## Environment Variables

| Name                             | Required | Default | Purpose                                                                            |
| -------------------------------- | -------- | ------- | ---------------------------------------------------------------------------------- |
| `TELEMETRY_BATCH_SIZE`           | no       | `500`   | Target size for Redis buffering and database batch flushes.                        |
| `TELEMETRY_FLUSH_INTERVAL_SEC`   | no       | `30`    | Interval for scheduled batch flushing and Redis queue record lifetime calculation. |
| `TELEMETRY_FLUSH_RETRY_TIME`     | no       | `3`     | Number of database flush attempts before buffered records are dropped.             |
| `DV_LATEST_METRIC_CACHE_TIMEOUT` | no       | `300`   | Redis lifetime for per-field latest-metric cache entries.                          |

## Gotchas

- Save payloads must be JSON objects with at least one metric and value. Metric names are limited to 64 characters.
- The per-device telemetry field limit is fixed at 50 distinct metric names and is not read from an environment variable.
- Authenticated saves throw `400` when the field limit is exceeded; transport saves silently skip writes when the limit cannot be satisfied.
- Field-limit cache misses query existing and soft-deleted latest-metric rows with `withDeleted()` and initialize Redis through a distributed single-flight lock.
- Field-limit checks retry the cache-initialization path a limited number of times before failing with a field-limit error.
- On save, data is placed into the Redis buffer first, then a WebSocket update is published and rule-threshold checks run. Rule-threshold errors are logged and do not fail the save.
- The Redis buffer publishes a flush signal when it approaches the configured batch threshold.
- A full buffer prevents transport/internal writes and returns load-protection behavior for authenticated saves; Redis pipeline failures are reported as buffer/system errors.
- The worker flushes buffered records on a schedule and on Redis flush signals. It deduplicates records, writes both history and latest-metric rows, skips records deleted before their timestamp, and applies database retry behavior.
- History reads merge non-flushed Redis records with PostgreSQL records, filter deleted metrics and timestamps, deduplicate by timestamp, and sort ascending or descending.
- The latest-metric lookup first reads Redis, then falls back to PostgreSQL rows, including soft-deleted rows to remove stale cached values.
- Deletes remove field-limit and latest-metric cache state, update latest-metric deletion timestamps, disable related telemetry rules, and publish a WebSocket delete event.
- History range requires `startTs` to be before `endTs`; the default history limit is 50 and the maximum returned limit is 200.
- The latest-metric cache timeout must be greater than the telemetry flush interval or application startup exits with a critical configuration error.
- Transport authentication failure raises the IP punishment counter and throws `DEVICE_TOKEN_NOT_FOUND` when the device token cannot resolve a device.

## File Map

- `src/telemetry/telemetry.controller.ts` — exposes authenticated telemetry CRUD and history routes.
- `src/telemetry/telemetry-transport.controller.ts` — exposes device-token telemetry routes and transport authentication/rate-limit behavior.
- `src/telemetry/telemetry.internal.controller.ts` — exposes the internal telemetry-save route.
- `src/telemetry/telemetry.module.ts` — registers entities, controllers, providers, and module imports.
- `src/telemetry/telemetry.service.ts` — orchestrates field limits, saves, latest/history reads, deletion, caching, WebSocket updates, and rule checks.
- `src/telemetry/telemetry-batch.service.ts` — implements Redis buffering, RediSearch history queries, batch-size signaling, and queue buffering.
- `src/telemetry/device-latest-metric-cache.service.ts` — implements latest-metric Redis caching and database-cache reconciliation.
- `src/worker/tasks/flush-telemetry.cron.ts` — periodically and on-demand flushes Redis telemetry batches into PostgreSQL/latest-metric tables.
- `src/telemetry/constants/telemetry.data.ts` — defines telemetry payload, buffer, history, latest, and parsed-result types.
- `src/telemetry/dto/telemetry.dto.ts` — validates telemetry save bodies, metric filters, history parameters, and buffer records.
- `src/telemetry/entities/telemetry.entity.ts` — defines typed PostgreSQL time-series telemetry storage.
- `src/telemetry/entities/device-latest-metric.entity.ts` — defines latest-metric values and deletion state.

## Open Questions

None.
