<!-- source: src/redis/**/*.ts | last-verified: daf0e7 -->

# Redis

## Overview

The Redis module provides application-wide ioredis command and pub/sub access for caching, queues, coordination, and WebSocket event distribution. It owns separate command and pub/sub clients, Redis readiness callbacks, channel subscriptions, and common key, hash, and list operations.

## Public API

Exports `RedisService`.

- `redisClient` exposes the native ioredis command client.
- `subscribe(channel, callback)` registers a callback and returns a `RedisSubscription` handle.
- `unsubscribe(channel, callback)` removes one callback and unsubscribes the channel when none remain.
- `RedisSubscription.unsubscribe()` removes the subscription registered by `subscribe`.
- `subscribeOnReadyEvent(callback)` registers an async command-client readiness callback.
- `unsubscribeOnReadyEvent(callback)` removes a readiness callback.
- `publish(channel, message)` publishes a string message through the pub/sub client.
- `set`, `get`, `del`, `rpush`, `lget`, hash helpers, and Lua-backed field helpers provide shared Redis operations.
- The module declares no HTTP controllers or DTO classes.

## Dependencies

- **Internal**: shared Redis key utilities and application constants.
- **External**: ioredis, Redis pub/sub, Lua, and hash-field expiration support.
- **Injected providers**: `ConfigService`.

## Data Model

- The service creates separate ioredis instances for commands and pub/sub.
- Objects and arrays are JSON-serialized before key or list storage; strings and numbers are stored directly.
- Pub/sub callbacks are indexed by channel and stored as a set of callback functions.
- `RedisSubscription` contains the channel and an unsubscribe function bound to that callback.
- Readiness callbacks are stored in a set and also invoke immediately when the command client is already ready.
- Redis key names used across modules are centralized in `RedisKey` rather than owned by this module.

## Environment Variables

| Name             | Required | Default     | Purpose                                 |
| ---------------- | -------- | ----------- | --------------------------------------- |
| `REDIS_HOST`     | no       | `localhost` | Redis server host.                      |
| `REDIS_PORT`     | no       | `6379`      | Redis server port.                      |
| `REDIS_PASSWORD` | no       | none        | Optional Redis authentication password. |

## Gotchas

- The command client sets an internal ready state on `ready` and clears it on `close`.
- Existing readiness callbacks execute immediately when registered after the command client becomes ready.
- Readiness callback failures are logged and do not change the ready state.
- Publishing uses the pub/sub client, while normal commands use the command client.
- Pub/sub subscriptions subscribe on the first callback for a channel and unsubscribe only after the final callback is removed.
- Calling `unsubscribe` for an unknown channel or callback is a no-op.
- `RedisSubscription.unsubscribe()` provides a bound way to remove the original callback.
- Incoming pub/sub callbacks execute independently; callback failures are logged without stopping later callbacks.
- Hash helpers can extend hash or field TTL through Lua or pipeline operations.
- `hgetdel` returns a hash field and deletes it atomically through Lua.
- List retrieval can optionally trim the consumed range so multiple consumers can drain a list.
- Module destruction attempts to quit both Redis clients and logs quit failures.

## File Map

- `src/redis/constants/redis.data.ts` — defines the pub/sub callback type and `RedisSubscription` handle.
- `src/redis/redis.module.ts` — registers and exports `RedisService`.
- `src/redis/redis.service.ts` — initializes Redis clients and implements command, Lua, lifecycle, and pub/sub operations.

## Open Questions

_None._
