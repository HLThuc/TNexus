<!-- source: src/worker/rules/**/*.ts | last-verified: e06950b -->

# Worker Rules

## Overview

The Worker Rules submodule exposes rule lookup, ownership validation, active-state updates, rule records, and ordered action lookup for rule queue execution.

## Public API

This submodule exports `RuleService`; it has no HTTP controller. `RuleWorkerService` contains startup Redis synchronization logic.

## Dependencies

- **Internal**: [Rules](./Rules.md), [Queue](./Queue.md), [Redis](./Redis.md), [Devices](./Devices.md), and [Users](./Users.md).
- **External**: PostgreSQL/TypeORM and Redis.
- **Injected providers**: `RuleService`, `Rule` repository, `RuleAction` repository, `DataSource`, `DeviceService`, `UserService`, `RedisService`, `EventEmitter2`, and `ConfigService`.

## Data Model

- Rule records provide a Redis-cleanup lookup map keyed by rule ID.
- Rule actions are retrieved by parent rule ID and execution order.
- Rule ownership and lookup are implemented directly in `RuleService`; ownership is validated through `UserService`.

## Environment Variables

_None._

## Gotchas

- `getRuleRecord` reads rules in bounded database batches and produces an ID-keyed map.
- `disableRule` updates the rule active flag directly.
- Ownership validation and individual rule/action lookups use `RuleService` directly rather than a shared rule service.
- Rule cleanup workers rely on `getRuleRecord` to identify metadata that has no matching database rule.

## File Map

- `src/worker/rules/rule.worker.module.ts` — registers rule repositories and exports `RuleService` for worker queue processors.
- `src/worker/rules/rule.worker.service.ts` — provides startup Redis synchronization for active rules.
- `src/rules/rule.service.ts` — provides rule, ownership, action, and cleanup access used by worker queue processors.

## Open Questions

None.
