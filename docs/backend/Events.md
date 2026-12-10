<!-- source: src/events/**/*.ts | last-verified: b52babb -->

# Events

## Overview

The Events module stores domain notifications and creates read-tracked deliveries for affected users. It exposes JWT-authenticated notification APIs, supports unread/read filtering and cursor-based lazy loading, and publishes new events over Redis-backed WebSocket channels. A shared event-emitter listener converts domain events into persisted notifications.

## Public API

Exports `EventService`.

- `GET /api/v1/notifications/count` — `EventController.getCount` returns the count for all, read, or unread notifications of the current user.
- `GET /api/v1/notifications` — `EventController.getEvents` lists the current user's notification deliveries with filtering and cursor-based lazy loading.
- `PATCH /api/v1/notifications/:id` — `EventController.setRead` marks one notification delivery as read.
- `POST /api/v1/notifications/read-pointer` — `EventController.markAllAsRead` advances the user's read pointer through a supplied event ID.
- `EventListener.onEvent` — listens for shared `EventUtil.EVENT` emissions and sends them to `EventService.pushEvent`.

The notification controller routes require JWT authentication and user rate-limit protection. Notification listing is scoped to the authenticated user's ID; the Swagger `userId` query parameter is not consumed by the service implementation.

### DTOs

`EventFilterDto`, `GetEventDto`, and `UptoIdDto` validate notification filters, lazy-loading limits and IDs, and read-pointer values.

## Dependencies

- **Internal**: [Users](./Users.md), [Redis](./Redis.md).
- **External**: PostgreSQL/TypeORM, Nest event emitter, Redis, class-validator, and Nest Swagger.
- **Injected providers**: `Event` repository, `UserEvent` repository, `UserEventPointer` repository, `UserService`, and `RedisService`.

## Data Model

- `Event` owns the PostgreSQL `events` entity, storing type, status, message, optional JSON detail, and timestamp.
- `UserEvent` owns per-user delivery state in `user_events`, keyed by the composite `(userId, eventId)` identity and including read state and delivery timestamp.
- `UserEventPointer` stores the latest acknowledged event ID for each user in `user_event_pointers`.
- Event types are `DEVICE_ONLINE`, `DEVICE_OFFLINE`, `RULE_TRIGGERED`, `ALARM_RAISED`, `USER_CREATED`, and `USER_DELETED`; event statuses are `ACTIVE` and `CLEARED`.
- Notification filters are `ALL`, `IS_READ`, and `NOT_READ`; list responses include event data, read state, count, and the final event ID used for lazy loading.

## Environment Variables

_None._

## Gotchas

- `pushEvent` persists the shared event before resolving recipients, then creates a `UserEvent` delivery for each affected user and manager ID.
- New event payloads are published through the Redis `EVENT` WebSocket channel to topic IDs for affected users.
- Notification counts are computed with a database subquery and capped at 100 returned rows.
- The read pointer makes event IDs up to its value appear read even if an individual `UserEvent.isRead` value is still false.
- Mark-all-read uses an insert-or-update operation that advances the pointer only when the supplied ID is newer.
- Mark-one-read updates only a delivery whose current `isRead` value is false and returns success only when exactly one row changes.
- Unread listing advances the effective starting ID to the read pointer and excludes pointer-covered rows as unread; read listing includes rows marked read individually or covered by the pointer.
- The cursor uses event ID and starts from `0`, while the list limit defaults to 30 and has a fixed maximum of 30.

## File Map

- `src/events/event.module.ts` — registers repositories, Redis/User imports, the notification controller, service, and event listener.
- `src/events/event.controller.ts` — exposes authenticated notification count, list, individual-read, and read-pointer routes.
- `src/events/event.service.ts` — implements delivery creation, filtering, counts, lazy loading, read state, and WebSocket publication.
- `src/events/constants/event.data.ts` — defines event types, statuses, filters, and public response types.
- `src/events/dto/event.dto.ts` — validates notification filters, lazy-loading parameters, and read-pointer IDs.
- `src/events/entities/event.entity.ts` — defines the `events` PostgreSQL entity.
- `src/events/entities/user-event.entity.ts` — defines per-user event deliveries and read state.
- `src/events/entities/user-event-pointer.entity.ts` — defines per-user read pointer state.
- `src/events/listeners/event.listener.ts` — translates shared event-emitter emissions into notification deliveries.

## Open Questions

_None._
