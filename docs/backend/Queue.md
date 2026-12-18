<!-- source: src/queue/**/*.ts | last-verified: b52babb -->

# Queue

## Overview

The Queue module bridges rule and email domain events to BullMQ jobs and Redis-backed scheduling state. It creates rule execution and rule-action queues, schedules recurring rules, stores threshold-rule metadata, removes obsolete jobs during rule updates or deletion, and queues email delivery work.

## Public API

Exports `RuleQueueService`.

- `RuleQueueService.addRule(ruleId, data)` stores rule metadata and schedules or records an active rule.
- `RuleQueueService.addRuleAction(telemetryService, attributeService, ruleId, executionOrder, totalActionNumber, firstAction?)` checks subconditions and queues the requested rule action directly.
- `RuleQueueService.removeRule(ruleId, data?)` removes rule metadata, queued actions, schedulers, and threshold state.
- `EmailQueueService.addToQueue(jobData)` adds an email delivery job.
- `RuleCreateListener`, `RuleUpdateListener`, `RuleDeleteListener`, `RuleThresholdListener`, and `SendEmailListener` translate domain events into queue operations.
- This module declares no HTTP controllers.

## Dependencies

- **Internal**: [Rules](./Rules.md), [Redis](./Redis.md), [Devices](./Devices.md), [Rpc](./Rpc.md), [Events](./Events.md).
- **External**: BullMQ and Redis.
- **Injected providers**: `RedisService`, `RuleService`, `RuleQueueService`, `EmailQueueService`, and the event listeners.

## Data Model

- BullMQ queue names are `rule`, `rule-action`, `email`, and `common-queue`.
- Rule metadata uses the Redis key `rule:meta:<ruleId>` and rule job identifiers use `rule:<ruleId>`.
- Repeatable rule schedulers use `rule-schedule:<ruleId>` as their scheduler identifier.
- Rule action job identifiers are generated and tracked in a Redis hash keyed by `rule:<ruleId>`.
- Threshold rules store a Redis record under `threshold-<deviceId>-<scope>-<metricName>` and do not create a primary rule queue job.
- Email jobs use the name `send email` and carry one of the forgot-password, OTP, or threshold-warning template payload types.

## Environment Variables

_None._

## Gotchas

- Rule creation listens only to active rules; inactive created rules do not acquire scheduling or metadata state.
- Rule updates remove existing metadata, jobs, schedulers, action jobs, and threshold state before re-adding active rules.
- Rule deletion removes the main rule job, repeat scheduler, generated action jobs, metadata, and threshold state where applicable.
- Threshold rules store only their condition and run interval in Redis; threshold events directly add the first rule action.
- Once rules use a delayed BullMQ job and disable the rule after execution.
- Daily schedules use a local-time cron pattern, while weekly schedules additionally add a start-time job when the current start time is future and not already on a configured weekday.
- Monthly schedules similarly add a start-time job when the future start date is outside the configured monthly days.
- Past start times are converted to a zero-delay immediate or overdue execution setup rather than a negative delay.
- Rule-action subconditions are checked before queueing: threshold subconditions compare telemetry or attributes, and time-range subconditions compare against the configured offset window.
- Rule-action jobs are removed on completion and failure, while email jobs retry with exponential backoff and retain a bounded failed-job history.

## File Map

- `src/queue/constants/rule-queue.data.ts` — defines BullMQ queue names.
- `src/queue/email-queues/email-queue.service.ts` — creates and adds email delivery jobs.
- `src/queue/listeners/rule-create.listener.ts` — schedules active rules after rule-created events.
- `src/queue/listeners/rule-delete.listener.ts` — removes rule state after rule-deleted events.
- `src/queue/listeners/rule-threshold.listener.ts` — starts threshold rule actions after threshold events.
- `src/queue/listeners/rule-update.listener.ts` — removes and re-schedules active rules after rule-updated events.
- `src/queue/listeners/send-email.listener.ts` — converts send-email events into email queue jobs.
- `src/queue/queue.module.ts` — registers queue providers and imports rule, Redis, email, device, RPC, and shared queue modules.
- `src/queue/rule-queues/rule-queue.service.ts` — stores rule metadata and schedules rule and threshold workflows.

## Open Questions

_None._
