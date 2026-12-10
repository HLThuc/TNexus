<!-- source: src/rate-limit/**/*.ts | last-verified: b52babb -->

# RateLimit

## Overview

The RateLimit module provides Redis-backed request limiting for IP addresses, authenticated normal users, and specific devices. It exposes a shared counter service, route decorators that attach guard metadata, and three NestJS guards that can reject requests with HTTP 429.

## Public API

Exports `RateLimitService`, `IpRateLimitGuard`, `UserRateLimitGuard`, and `DeviceRateLimitGuard`.

- `RateLimitService.isAllowed(key, limit, windowSec)` increments and checks a Redis sliding-window counter.
- `RateLimitService.raiseValue(key, limit, windowSec, value)` adds a custom amount to the current window counter.
- `IpRateLimit(limit, windowSec, extraKey?)` attaches IP rate-limit metadata to a route handler.
- `UserRateLimit(limit, windowSec, extraKey?)` attaches authenticated-user rate-limit metadata to a route handler.
- `DeviceRateLimit(limit, windowSec, extraKey?)` attaches per-device rate-limit metadata to a route handler.
- `IpRateLimitGuard`, `UserRateLimitGuard`, and `DeviceRateLimitGuard` implement `CanActivate`.
- The module declares no HTTP controllers or DTO classes.

## Dependencies

- **Internal**: [Redis](./Redis.md), [Auth](./Auth.md), [Users](./Users.md).
- **External**: Redis and Lua scripts executed through ioredis.
- **Injected providers**: `RedisService` and `Reflector`.

## Data Model

- Redis counters use a window-indexed key pattern owned by `RedisKey.rateLimit`.
- IP guard keys combine the client IP with an extra route key.
- User guard keys combine the authenticated normal user's ID with an extra route key.
- Device guard keys combine the route's device ID with an extra route key.
- Route metadata contains a limit, window duration, and optional extra key.
- `RateLimitExtraKey` provides shared names for telemetry and attribute operations.

## Environment Variables

_None._

## Gotchas

- The counter estimates usage across the previous and current fixed windows using elapsed time in the current window.
- A request is rejected if the estimated usage already reaches the configured limit.
- Successful limit checks increment the current Redis counter by one; `raiseValue` can increment by a custom amount.
- The current counter key expires after multiple window durations.
- Missing route metadata allows the request in all three guards.
- The IP guard derives its extra key from the route context when one is not supplied.
- The user guard applies only to authenticated accounts with the `USER` role.
- The device guard requires a route `deviceId` and an authenticated `USER`; privileged or unrelated requests are not limited by it.
- Any rejected check throws an HTTP 429 exception.

## File Map

- `src/rate-limit/constants/rate-limit.data.ts` — defines metadata types, shared operation keys, thresholds, windows, and route decorators.
- `src/rate-limit/guards/device-rate-limit.guard.ts` — applies limits from route device IDs.
- `src/rate-limit/guards/ip-rate-limit.guard.ts` — applies limits by client IP.
- `src/rate-limit/guards/user-rate-limit.guard.ts` — applies limits to authenticated normal users.
- `src/rate-limit/rate-limit.module.ts` — registers and exports the rate-limit service and guards as a global module.
- `src/rate-limit/rate-limit.service.ts` — executes Redis sliding-window Lua counters.

## Open Questions

_None._
