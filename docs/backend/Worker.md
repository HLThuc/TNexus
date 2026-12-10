<!-- source: src/worker/**/*.ts | last-verified: e06950b -->

# Worker

## Overview

The Worker module runs the standalone NestJS worker process. It composes MQTT integration, BullMQ consumers, scheduled database and telemetry tasks, persistent RPC delivery, email delivery, device status coordination, rule execution, and Redis-to-WebSocket fan-out.

## Submodules

- [Worker MQTT](./Worker.Mqtt.md) — broker authentication, ACL authorization, MQTT subscriptions, and incoming publish dispatch.
- [Worker Queue](./Worker.Queue.md) — common, rule, rule-action, and email BullMQ workers.
- [Worker Email](./Worker.Email.md) — Resend delivery and template rendering.
- [Worker Websocket](./Worker.Websocket.md) — WebSocket authentication, subscriptions, heartbeat, and Redis channel broadcasting.
- [Worker Tasks](./Worker.Tasks.md) — telemetry flushing and scheduled database cleanup.
- [Worker RPC](./Worker.Rpc.md) — persistent RPC queue processing and MQTT delivery.
- [Worker Device](./Worker.Device.md) — online/offline status jobs and status-check scheduling.
- [Worker Attributes](./Worker.Attributes.md) — attribute reads used by MQTT and status workers.
- [Worker Rules](./Worker.Rules.md) — rule lookup, ownership validation, rule disabling, and action lookup.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Auth](./Auth.md), [Attributes](./Attributes.md), [Events](./Events.md), [Mqtt](./Mqtt.md), [Queue](./Queue.md), [Redis](./Redis.md), [Rpc](./Rpc.md), [Rules](./Rules.md), [Telemetry](./Telemetry.md), and [Users](./Users.md).
- **External**: BullMQ, Mosquitto, PostgreSQL/TypeORM, Redis, Resend, Nest schedules, EventEmitter, and WebSocket `ws`.
- **Injected providers**: worker modules assemble MQTT, device, attribute, RPC, rule, email, Redis, task, auth, event, and WebSocket providers.

## Environment Variables

| Name                           | Required | Default     | Purpose                                                       |
| ------------------------------ | -------- | ----------- | ------------------------------------------------------------- |
| `ENVIRONMENT`                  | no       | none        | Loads development `.env` configuration before worker startup. |
| `MQTT_BACKEND_USERNAME`        | yes      | none        | Backend account username used by the MQTT worker.             |
| `MQTT_BACKEND_PASSWORD`        | yes      | none        | Backend account password used by the MQTT worker.             |
| `MAX_WEBSOCKET_CLIENT`         | no       | `500`       | Maximum number of tracked WebSocket client subscriptions.     |
| `TELEMETRY_BATCH_SIZE`         | no       | `500`       | Target telemetry buffer size used by scheduled flushing.      |
| `TELEMETRY_FLUSH_INTERVAL_SEC` | no       | `30`        | Scheduled telemetry flush interval.                           |
| `TELEMETRY_FLUSH_RETRY_TIME`   | no       | `3`         | Database flush retry count.                                   |
| `RESEND_API_KEY`               | no       | none        | Resend API credential.                                        |
| `EMAIL_FROM_TEXT`              | no       | none        | Sender text passed to Resend.                                 |
| `JWT_ACCESS_SECRET`            | yes      | none        | JWT access-token verification secret.                         |
| `JWT_ACCESS_EXPIRES_IN`        | yes      | none        | JWT access-token lifetime.                                    |
| `REDIS_HOST`                   | no       | `localhost` | Redis host.                                                   |
| `REDIS_PORT`                   | no       | `6379`      | Redis port.                                                   |
| `REDIS_PASSWORD`               | no       | none        | Optional Redis password.                                      |

## Worker Composition

- Development environment loading occurs before infrastructure modules initialize.
- Worker infrastructure includes global Config, EventEmitter, schedules, TypeORM, and the application health module.
- The worker imports MQTT, task, device, queue, RPC, user, WebSocket, auth, attribute, and email modules.
- Redis and BullMQ are shared across status, rule, email, telemetry, and RPC workflows.

## Open Questions

None.
