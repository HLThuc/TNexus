<!-- source: src/worker/rules/**/*.ts | last-verified: e06950b -->

# Worker Rules

## Overview

The Worker Rules submodule exposes rule lookup, ownership validation, active-state updates, rule records, and ordered action lookup for rule queue execution.

## Public API

This submodule exports `RuleWorkerService`; it has no HTTP controller.

## Dependencies

- **Internal**: [Rules](./Rules.md), [Queue](./Queue.md), and shared rule services.
- **External**: PostgreSQL/TypeORM.
- **Injected providers**: `RuleWorkerService`, `RuleSharedService`, and `Rule` repository.

## Data Model

- Rule records provide a Redis-cleanup lookup map keyed by rule ID.
- Rule actions are retrieved by parent rule ID and execution order.
- Rule ownership and lookup are delegated to the shared rule service.

## Environment Variables

_None._

## Gotchas

- `getRuleRecord` reads rules in bounded database batches and produces an ID-keyed map.
- `disableRule` updates the rule active flag directly.
- Ownership validation and individual rule/action lookups reuse shared rule behavior rather than duplicating authorization logic.
- Rule cleanup workers rely on `getRuleRecord` to identify metadata that has no matching database rule.

## File Map

- `src/worker/rules/rule.worker.module.ts` — registers rule repositories/shared services and exports `RuleWorkerService`.
- `src/worker/rules/rule.worker.service.ts` — provides rule and action access for worker queue processors.

## Open Questions

None.
