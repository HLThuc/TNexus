<!-- source: src/rules/**/*.ts | last-verified: e38e6df -->

# Rules

## Overview

The Rules module manages threshold and scheduled automation rules with ordered actions. It exposes JWT-authenticated CRUD APIs, validates ownership and device targets, limits the number of rules per user, and persists rule conditions and actions in PostgreSQL. It also synchronizes active rules with Redis and BullMQ through lifecycle events and processes threshold triggers from telemetry and attributes.

## Public API

Exports `RuleService`.

- `POST /api/v1/rules` — `RuleController.createNewRule` creates a rule owned by the supplied or current user.
- `GET /api/v1/rules` — `RuleController.getRules` lists rules for the current user or a permitted filtered user.
- `GET /api/v1/rules/:id` — `RuleController.getRuleByDeviceId` retrieves a rule with owner and ordered actions.
- `PUT /api/v1/rules/:id` — `RuleController.updateRule` replaces a rule's settings and action list.
- `DELETE /api/v1/rules/:id` — `RuleController.deleteRule` deletes a rule and emits its deleted lifecycle event.

All rule routes require JWT authentication and user rate-limit protection. Rule-owner access is checked by `RuleService.validateRuleOwnership` through `UserService.validateUserManager` and the user-management hierarchy.

### DTOs

`CreateRuleDto`, `UpdateRuleDto`, `GetRulesByUserIdQuery`, and `RuleMetaDto` validate rule ownership, conditions, activity state, action arrays, and rule metadata. Action DTOs validate action types, subconditions, execution order, and action configuration.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Redis](./Redis.md), [Telemetry](./Telemetry.md), [Users](./Users.md), [Queue](./Queue.md).
- **External**: PostgreSQL/TypeORM, Redis, Nest event emitter, Nest Config, class-validator, and Nest Swagger.
- **Injected providers**: `Rule` repository, `RuleAction` repository, `DataSource`, `DeviceService`, `UserService`, `RedisService`, `EventEmitter2`, `ConfigService`.

## Data Model

- `Rule` owns the PostgreSQL `rules` entity, including owner ID, name, active state, JSON condition, minimum interval, timestamps, and ordered actions.
- `RuleAction` owns the PostgreSQL `rule_actions` entity, keyed by rule ID and execution order, with action type, optional subcondition, and optional action configuration.
- Rule conditions support threshold, once, daily, weekly, and monthly scheduling types.
- Rule actions support `NONE`, `SET_DATA`, `DELAY`, and `NOTIFICATION`; subconditions support time ranges and metric thresholds.
- Redis stores threshold run state and rule metadata used by queue and threshold processing.
- Lifecycle events are `rule.created`, `rule.updated`, `rule.deleted`, and `rule.triggered`.

## Environment Variables

| Name                | Required | Default | Purpose                           |
| ------------------- | -------- | ------- | --------------------------------- |
| `MAX_RULE_PER_USER` | no       | `10`    | Maximum rules allowed for a user. |

## Gotchas

- Rule creation acquires a PostgreSQL advisory lock keyed by user ID before counting existing rules and creating the rule.
- The rule limit applies to persisted rules for the resolved owner and is loaded when the application starts.
- Threshold conditions validate the target device, and `SET_DATA` actions validate their target device before create or update commits.
- Rule actions are sorted by execution order and must be contiguous from zero with no gaps; create/update normalization replaces supplied action indexes with array indexes.
- Updates delete all existing rule actions within the transaction before inserting the replacement action records.
- Schedule conditions require future start times; once, daily, weekly, and monthly schedules use different queue scheduling paths.
- `RuleDeletedEvent` is emitted after successful rule deletion so queue cleanup and rule-state removal can run.
- Startup synchronization waits for Redis readiness and sequentially emits delete-then-create lifecycle events for active database rules in batches.
- Threshold processing ignores repeated updates within the configured minimum interval and ignores values that do not satisfy the threshold operator.
- When threshold-triggered metrics are removed or a threshold Redis key is found but points to a missing rule, the module deactivates or reports the inconsistent state through its existing error paths.

## File Map

- `src/rules/rule.module.ts` — registers rule entities, repositories, controller, service, Redis, device, user, and shared rule dependencies.
- `src/rules/rule.controller.ts` — exposes rule CRUD HTTP routes.
- `src/rules/rule.service.ts` — implements rule CRUD, startup synchronization, ownership validation, threshold processing, and lifecycle events.
- `src/rules/constants/rule.data.ts` — defines condition/action enums and queued-rule data types.
- `src/rules/constants/rule.example.ts` — defines Swagger create/update rule examples.
- `src/rules/constants/rule-action.data.ts` — defines subconditions and rule-action configuration types.
- `src/rules/constants/rule-action.example.ts` — defines rule-action Swagger examples.
- `src/rules/dto/rule.dto.ts` — validates rule conditions and create/update/list DTOs.
- `src/rules/dto/rule-action.dto.ts` — validates rule-action subconditions and configurations.
- `src/rules/entities/rule.entity.ts` — defines the `rules` PostgreSQL entity.
- `src/rules/entities/rule-action.entity.ts` — defines the `rule_actions` PostgreSQL entity.
- `src/rules/events/rule-created.event.ts` — defines the rule-created lifecycle event.
- `src/rules/events/rule-updated.event.ts` — defines the rule-updated lifecycle event.
- `src/rules/events/rule-deleted.event.ts` — defines the rule-deleted lifecycle event.
- `src/rules/events/rule-threshold.event.ts` — defines threshold-triggered action events.

## Open Questions

_None._
