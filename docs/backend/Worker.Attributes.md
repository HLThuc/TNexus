<!-- source: src/worker/attributes/**/*.ts | last-verified: e06950b -->

# Worker Attributes

## Overview

The Worker Attributes submodule provides direct PostgreSQL attribute reads for worker consumers such as MQTT attribute replies and device status interval lookup.

## Public API

This submodule exports `AttributeWorkerService`; it has no HTTP controller.

## Dependencies

- **Internal**: [Attributes](./Attributes.md).
- **External**: PostgreSQL/TypeORM.
- **Injected providers**: `AttributeWorkerService` and the `Attribute` repository.

## Data Model

- Attributes are queried by device ID, attribute scope, and metric key.
- Multi-key reads return key-filtered attribute data with update/creation timestamp and value.
- Supported scopes are resolved through the shared attribute scope enum.

## Environment Variables

_None._

## Gotchas

- `getAttribute` returns `null` when no row is found and logs repository exceptions before returning `null`.
- `getDataWithFilter` returns an empty object for missing data or repository failures.
- Optional key filtering omits the filter only when no keys are supplied, so an empty key list retrieves all scope attributes.
- Returned attribute timestamps use the latest update time or creation time.

## File Map

- `src/worker/attributes/attribute.worker.module.ts` — registers the attribute entity and exports `AttributeWorkerService`.
- `src/worker/attributes/attribute.worker.service.ts` — reads one or multiple attributes for worker workflows.

## Open Questions

None.
