<!-- source: src/worker/queue/**/*.ts | last-verified: e06950b -->

# Worker Queue

## Overview

The Worker Queue submodule processes BullMQ jobs for common device/RPC tasks, rule execution and rule actions, and email delivery. It also listens for common-job EventEmitter events and creates queued work with optional BullMQ callbacks.

## Public API

This submodule has no HTTP controllers. It processes the following BullMQ queues:

- `common-queue` — device status events and persistent-RPC send jobs.
- `rule` — rule trigger jobs that schedule rule actions.
- `rule-action` — individual rule actions.
- `email` — rendered email delivery jobs.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Events](./Events.md), [Queue](./Queue.md), [Rpc](./Rpc.md), [Rules](./Rules.md), [Telemetry](./Telemetry.md), [Attributes](./Attributes.md), [Redis](./Redis.md), and [Email](./Worker.Email.md).
- **External**: BullMQ and Redis.
- **Injected providers**: `CommonQueueService`, `CommonQueueWorker`, `CommonJobListener`, `RuleQueueWorker`, `RuleQueueService`, `EmailQueueWorker`, `EmailService`, `SendEmailListener`, `RuleService`, `RuleWorkerService`, and `RpcWorkerService`.

## Data Model

- Common jobs are dispatched by `CommonJobName` and may validate device status or device-ID payload DTOs.
- Rule jobs contain rule ID, action count, and whether the rule is disabled as part of execution.
- Rule-action jobs contain the rule ID and action execution order.
- SET_DATA actions call internal telemetry or attribute HTTP endpoints.
- Notification actions can build email threshold warnings and enqueue email jobs.
- Email jobs contain template type, subject, recipient, and template context.

## Environment Variables

_No worker-queue-specific environment variables are read in this submodule. Redis/BullMQ configuration is shared from the infrastructure modules._

## Gotchas

- Common worker failures are logged, while individual handlers catch and log domain-handler errors.
- Rule workers have separate BullMQ workers for rule triggering and rule-action execution.
- Rule cleanup scans Redis rule metadata and removes stale rule metadata for IDs no longer present in PostgreSQL.
- Rule cleanup runs on a scheduled cron.
- SET_DATA actions target internal telemetry or attribute routes using the worker-host endpoint.
- Email rendering and delivery is delegated to `EmailService` and `EmailQueueWorker`.
- Queue workers close their BullMQ resources during module destruction.

## File Map

- `src/worker/queue/queue.worker.module.ts` — registers queue services and workers.
- `src/worker/queue/common/common.queue.service.ts` — creates and adds common BullMQ jobs.
- `src/worker/queue/common/common-queue.worker.ts` — processes common device-status and persistent-RPC jobs.
- `src/worker/queue/listeners/common-job.listener.ts` — converts common-job EventEmitter events into queue jobs.
- `src/worker/queue/rule-queues/rule-queue.worker.ts` — executes rule and rule-action jobs and cleans stale rule metadata.
- `src/worker/queue/email-queues/email-queue.worker.ts` — loads templates, renders context, and sends email jobs.

## Open Questions

None.
