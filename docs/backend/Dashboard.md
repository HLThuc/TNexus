<!-- source: src/dashboards/**/*.ts | last-verified: e06950b -->

# Dashboard

## Overview

The Dashboard module manages dashboard metadata, preset widget layouts, and custom HTML dashboards for users. It exposes authenticated CRUD APIs, applies JWT and per-user rate-limit protection, performs role-aware ownership checks, and uses PostgreSQL transactions for default-dashboard and multi-table updates.

## Public API

Exports `DashboardService`.

### Authenticated routes — JWT on every route

- `POST /api/v1/dashboards` — creates a dashboard and optional preset/custom configuration.
- `GET /api/v1/dashboards` — lists dashboards with cursor pagination and optional case-insensitive name filtering.
- `GET /api/v1/dashboards/:id` — retrieves dashboard metadata and associated preset or custom configuration.
- `PUT /api/v1/dashboards/:id` — updates dashboard metadata and associated configuration.
- `DELETE /api/v1/dashboards/:id` — deletes a dashboard.

The controller is currently excluded from Swagger with `@ApiExcludeController()`.

### DTOs

- `CreateDashboardDto` validates dashboard name, owner ID, custom/preset mode, custom HTML, and widget configuration.
- `UpdateDashboardDto` validates optional dashboard updates and owner changes.
- `ListDashboardDto` validates `lastId`, `limit`, and `keyword` pagination/filter parameters.
- The update controller currently binds `CreateDashboardDto` for its request body, despite also defining `UpdateDashboardDto`.

## Dependencies

- **Internal**: [Users](./Users.md), [RateLimit](./RateLimit.md).
- **External**: PostgreSQL/TypeORM, Nest Config, Passport JWT, Nest Swagger, and class-validator.
- **Injected providers**: `Dashboard`, `PresetDashboard`, and `CustomDashboard` repositories, `DataSource`, `UserService`, and `ConfigService`.

## Data Model

- `Dashboard` stores a dashboard's `id`, `userId`, `name`, `isCustom`, `isDefault`, timestamps, and delete timestamp in the PostgreSQL `dashboards` table.
- `CustomDashboard` stores custom HTML in `custom_dashboards`, keyed by `dashboard_id` with a one-to-one relation to `Dashboard`.
- `PresetDashboard` stores a JSONB `presetConfig` array in `preset_dashboards`, keyed by `dashboard_id` with a one-to-one relation to `Dashboard`.
- Widget types are `TOGGLE_BUTTON`, `SINGLE_PRESS_BUTTON`, `SWITCH_BUTTON`, `SIGNAL_LED`, `TEXT_SWITCH`, `VALUE_TABLE`, and `SEND_VALUE`.
- Widget targets use telemetry, client/server/shared attributes, or RPC scopes. RPC is available only for `SINGLE_PRESS_BUTTON` and `SEND_VALUE`; the other widget target types exclude RPC.
- Preset widgets contain a name, layout, and type-specific target. Layout `x` and `y` are non-negative; `width` and `height` are at least 1.
- Device IDs are limited to 19 characters and metric names to 64 characters. Widget names are limited to 150 characters.
- Widget values are validated as JSON-safe metric values with a nesting/depth limit of 4.

## Environment Variables

| Name                     | Required | Default | Purpose                                       |
| ------------------------ | -------- | ------- | --------------------------------------------- |
| `MAX_DASHBOARD_PER_USER` | no       | `2`     | Maximum dashboards allowed for a `USER` role. |

## Gotchas

- A normal `USER` must acquire the PostgreSQL advisory transaction lock `dashboards:<userId>` before counting dashboards. This serializes dashboard-limit checks for concurrent creates.
- The dashboard limit applies only to the `USER` role; `ADMIN` and `SUPER_ADMIN` roles bypass it.
- Creating or updating a dashboard with `isDefault=true` clears existing defaults for the target user in the same transaction.
- Custom HTML is optional and limited to `1 MB` (1,048,576 characters). Preset dashboards allow at most 20 widgets.
- `name` is required for create and limited to 150 characters. `isCustom` and `isDefault` are required when creating.
- `presetConfig` is intended for `isCustom=false`; `customHtml` is intended for `isCustom=true`. Conditional validation skips unrelated fields.
- List pagination fetches `limit + 1` rows to detect a next page and defaults `limit` to 5.
- `lastId` is a numeric-string cursor and `limit` accepts values from 1 through 100. `keyword` performs a case-insensitive name search.
- SUPER_ADMIN list queries are not scope-filtered; ADMIN list queries include the admin and direct child IDs; USER list queries include only dashboards owned by the current user.
- Creating with `userId` validates that the current manager may manage that owner; otherwise the current user's ID is used.
- Get and delete operations accept another user's dashboard only after `validateUserManager` confirms the caller can manage that owner.
- Admin updates may target only direct child users or the admin's own dashboard. Normal users cannot change ownership to another user.
- Updating custom HTML or preset configuration uses an insert-or-update query with the dashboard ID as the conflict key.
- Deleting a dashboard uses `repository.delete({ id })`, returns `false` if no row was affected, and relies on the database foreign key cascade to remove the associated custom/preset rows.
- The delete response currently uses the misspelled JSON field `sucess`, while create/update responses use `success`.

## File Map

- `src/dashboards/dashboard.controller.ts` — exposes authenticated dashboard CRUD routes.
- `src/dashboards/dashboard.module.ts` — registers dashboard entities and providers.
- `src/dashboards/dashboard.service.ts` — implements dashboard CRUD, role/ownership rules, limits, and transactions.
- `src/dashboards/dashboard.service.spec.ts` — unit tests dashboard service behavior.
- `src/dashboards/constants/dashboard.data.ts` — defines widget enums and dashboard service types.
- `src/dashboards/constants/dashboard.example.ts` — provides Swagger payload examples.
- `src/dashboards/dto/dashboard.dto.ts` — validates dashboard and widget DTOs.
- `src/dashboards/dto/dashboard.dto.spec.ts` — unit tests dashboard DTO validation.
- `src/dashboards/entities/dashboard.entity.ts` — defines the `dashboards` entity.
- `src/dashboards/entities/custom-dashboard.entity.ts` — defines custom HTML dashboard storage.
- `src/dashboards/entities/preset-dashboard.entity.ts` — defines preset widget storage.

## Open Questions

None.
