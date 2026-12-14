<!-- source: src/config/config.ts | src/config/config.type.ts | src/rate-limit/**/*.ts | src/shared/utils/rate-limit-key.util.ts | last-verified: 67e8bcc -->

# RateLimit

## Overview

The RateLimit module provides Redis-backed request limiting for IP addresses, authenticated normal users, and specific devices. Route handlers declare a named `RateLimitKey`; guards resolve the matching limit and window from `src/config/config.ts`, or use the category default when no entry or partial entry exists.

## Public API

Exports `RateLimitService`, `IpRateLimitGuard`, `UserRateLimitGuard`, and `DeviceRateLimitGuard`.

- `RateLimitService.isAllowed(key, limit, windowSec)` increments and checks a Redis fixed-window counter estimate.
- `RateLimitService.raiseValue(key, limit, windowSec, value)` adds a custom amount to the current counter.
- `IpRateLimit(planKey, extraKey?)` attaches IP rate-limit metadata to a route handler.
- `UserRateLimit(planKey, extraKey?)` attaches authenticated-user metadata to a route handler.
- `DeviceRateLimit(planKey, extraKey?)` attaches per-device metadata to a route handler.
- `IpRateLimitGuard`, `UserRateLimitGuard`, and `DeviceRateLimitGuard` implement `CanActivate`.
- The module declares no HTTP controllers or DTO classes.

The `limit` and `windowSec` values are no longer hardcoded in the decorators. `appConfig.rateLimit.entries` maps `RateLimitKey` values to optional `user`, `device`, and `ip` windows; `appConfig.rateLimit.default` supplies fallback windows for all three categories.

## Dependencies

- **Internal**: [Redis](./Redis.md), [Auth](./Auth.md), [Users](./Users.md).
- **External**: Redis and Lua scripts executed through ioredis.
- **Injected providers**: `RedisService` and `Reflector`.

## Data Model

- Redis counters use window-indexed keys owned by `RedisKey.rateLimit`.
- `RateLimitKeyUtil.byIp`, `byUser`, and `byDevice` build the IP, authenticated-user, and device counter keys.
- Route metadata contains a named plan key and optional extra key.
- `RateLimitEntry` is a partial map of named plans to optional `user`, `device`, and `ip` windows.
- `RateLimitWindow` contains `limit` and `windowSec`.
- Missing route metadata allows the request in all three guards.
- A guard first uses `appConfig.rateLimit.default.<category>`, then overrides it only when the matching entry contains that category.
- Transport attribute and telemetry routes use IP limits as coarse abuse guards. Successful requests additionally resolve the device and increment the corresponding per-device attribute or telemetry window.

| Configuration location                        | Purpose                                                     |
| --------------------------------------------- | ----------------------------------------------------------- |
| `src/config/config.ts`                        | Defines named plans and default limits/windows by category. |
| `src/config/config.type.ts`                   | Types the entries and required default windows.             |
| `src/rate-limit/constants/rate-limit-key.ts`  | Defines stable named plan keys used by routes and services. |
| `src/rate-limit/constants/rate-limit.data.ts` | Defines route decorators and shared operation extra keys.   |

## Environment Variables

_None._ Rate-limit plans are currently compile-time application configuration in `src/config/config.ts`, not environment variables.

## Gotchas

- The counter estimates usage across the previous and current fixed windows using elapsed time in the current window.
- A request is rejected if estimated usage already reaches the configured limit.
- Successful `isAllowed` checks increment the current Redis counter by one; `raiseValue` can increment it by a custom amount.
- The current counter key expires after multiple window durations.
- The IP guard derives its extra key from the route class and handler when one is not supplied.
- The user guard applies only to authenticated accounts with the `USER` role.
- The device guard requires a route `deviceId` and an authenticated `USER`; privileged or unrelated requests are not limited by it.
- Transport routes share IP guard counters with a static extra key, while successful transport operations also count against the real per-device telemetry or attribute plan.
- Authentication failures on transport routes may trigger separate IP punishment logic; transport IP limits must remain conservative for devices behind NAT.
- Any rejected check throws `ExceptionMessages.TOO_MANY_REQUESTS` with HTTP 429.

## File Map

- `src/config/config.ts` — defines named rate-limit plans and defaults.
- `src/config/config.type.ts` — defines rate-limit configuration types.
- `src/rate-limit/constants/rate-limit-key.ts` — defines named plan keys.
- `src/rate-limit/constants/rate-limit.data.ts` — defines metadata types, shared operation keys, and route decorators.
- `src/rate-limit/guards/device-rate-limit.guard.ts` — applies limits from route device IDs.
- `src/rate-limit/guards/ip-rate-limit.guard.ts` — applies limits by client IP.
- `src/rate-limit/guards/user-rate-limit.guard.ts` — applies limits to authenticated normal users.
- `src/rate-limit/rate-limit.module.ts` — registers and exports the rate-limit service and guards as a global module.
- `src/rate-limit/rate-limit.service.ts` — executes Redis sliding-window Lua counters.
- `src/shared/utils/rate-limit-key.util.ts` — builds IP, user, and device counter keys.

## Open Questions

_None._
