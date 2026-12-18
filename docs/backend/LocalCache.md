<!-- source: src/local-cache/**/*.ts | src/shared/utils/local-cache-key.util.ts | last-verified: 40d1940 -->

# Local Cache

## Overview

The Local Cache module provides a shared in-process cache wrapper for NestJS services. It registers a Nest cache manager and exposes `CacheService` for bounded get, set, and delete operations. Users and devices use it as a short-lived first-level cache before Redis or PostgreSQL lookups.

## Public API

- `LocalCacheModule` — registers `CacheService` and exports it to importing modules.
- `CacheService.get(key)` — retrieves a cached value or `undefined`.
- `CacheService.set(key, value, ttlMs)` — stores a value with a caller-provided TTL in milliseconds.
- `CacheService.del(key)` — removes a key from the cache and tracked-key set.
- `LocalCacheKey` — centralizes key construction for user and device cache entries.

## Dependencies

- **Internal**: [Users](./Users.md) and [Devices](./Devices.md) consume `CacheService`; Redis subscribers invalidate entries during user and device updates.
- **External**: NestJS cache manager (`@nestjs/cache-manager`) and NestJS core.
- **Injected providers**: Nest cache manager `Cache` instance.

## Data Model

- The cache is process-local and has no separate database entity or Redis key namespace.
- `CacheService` tracks known keys in a `Map` with a maximum of 20,000 entries.
- When the key limit is reached, `set()` evicts the oldest tracked key before storing a new key.
- Existing key tracking is retained when `set()` is called for an already tracked key.
- Key patterns owned by `LocalCacheKey` include:
  - `usr:deleted:<userId>` — local soft-deletion state.
  - `usr:vld-get:<includeDeleted>:<userId>` — local safe-user lookup, with `includeDeleted` represented as `1` or `0`.
  - `dv:<deviceId>` — local device lookup by ID.
  - `dvtk:<deviceToken>` — local device lookup by token.

## Environment Variables

_None._

## Gotchas

- This cache is not shared across backend processes; Redis remains the shared cache and invalidation channel.
- TTL is supplied by each caller rather than centrally configured by `LocalCacheModule`.
- Device lookups use a 60-second local TTL, while user lookup and deletion entries use a 30-second local TTL.
- Redis miss or update flows are responsible for repopulating or invalidating local entries; deleting an entry in one process does not directly invalidate the same entry in every process.
- The teracked-key map is used for bounded eviction, but it is separate from the cache manager's own TTL stat.
- Redis update subscriptions remove relevant local entries when the update payload identifies a user or device.
- `CacheService.del()` removes both the cache entry and its tracked-key record.
- Cache misses fall through to Redis and then to PostgreSQL or entity lookup as implemented by the consuming service.

## File Map

- `src/local-cache/local-cache.module.ts` — registers the cache manager and exports `CacheService`.
- `src/local-cache/local-cache.service.ts` — implements bounded get, set, and delete operations.
- `src/shared/utils/local-cache-key.util.ts` — defines shared user and device local-cache key formats.

## Open Questions

None.
