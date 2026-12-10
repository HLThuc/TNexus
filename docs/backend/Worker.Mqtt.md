<!-- source: src/worker/mqtt/**/*.ts | last-verified: e06950b -->

# Worker MQTT

## Overview

The Worker MQTT submodule authenticates and authorizes Mosquitto clients, reports device online/offline status, maintains the worker's broker connection, dispatches incoming RPC and attribute requests, and publishes worker MQTT events.

## Public API

- `POST /api/v1/mqtt/auth/user` — `MqttWorkerController.authenticateUser` accepts the configured backend account or a matching UUID device-token username/client ID.
- `POST /api/v1/mqtt/auth/acl` — `MqttWorkerController.authorizeAcl` validates topic scope and publish/subscribe permissions for devices.
- `POST /api/v1/mqtt/devices/offline` — `MqttWorkerController.deviceOfflineNotify` marks a device offline and schedules status handling.
- `POST /api/v1/mqtt/devices/online` — `MqttWorkerController.deviceOnlineNotify` marks a device online, removes pending offline status checks, and queues persistent RPC delivery.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Attributes](./Attributes.md), [Rpc](./Rpc.md), [Redis](./Redis.md), [Mqtt](./Mqtt.md), and [Queue](./Queue.md).
- **External**: Mosquitto over MQTT, Redis, Nest Config, EventEmitter, and class-validator UUID checks.
- **Injected providers**: `MqttWorkerService`, `MqttWorkerController`, `publishMqttWorkerListener`, `DeviceService`, `DeviceWorkerService`, `RpcWorkerService`, `AttributeWorkerService`, `RateLimitService`, and `RedisService`.

## Data Model

- MQTT authentication supports a configured backend username/password pair and UUID device tokens matching their MQTT client ID.
- Broker topics use the shared MQTT prefix and scopes for status, telemetry, attributes, and RPC.
- Attribute request payloads are validated as `MqttGetAttributeDto` and may filter client or shared attributes by key.
- Persistent RPC responses are identified by UUID and checked against Redis before database updates.

## Environment Variables

| Name                    | Required | Default | Purpose                                                              |
| ----------------------- | -------- | ------- | -------------------------------------------------------------------- |
| `MQTT_BACKEND_USERNAME` | yes      | none    | Backend account username allowed to bypass normal device ACL checks. |
| `MQTT_BACKEND_PASSWORD` | yes      | none    | Backend account password used for broker authentication.             |

## Gotchas

- The MQTT broker URL is hard-coded to `mqtt://mosquitto:1883`.
- The broker connection subscribes to device status responses, RPC two-way responses, and attribute request wildcards.
- Incoming topic parsing validates scope and UUID device-token structure before dispatch.
- Device status responses update the device status cache through `DeviceService`.
- Attribute requests reply through EventEmitter events and MQTT publication helpers.
- Persistent RPC responses are ignored unless the Redis persistent-RPC state and database processing record still allow processing.
- Publish events from other services are bridged to MQTT through `publishMqttWorkerListener`.

## File Map

- `src/worker/mqtt/mqtt.worker.module.ts` — registers MQTT controller, service, listener, Redis, device, RPC, attribute, and rate-limit dependencies.
- `src/worker/mqtt/mqtt.worker.controller.ts` — exposes broker auth/ACL and device-status webhook routes.
- `src/worker/mqtt/mqtt.worker.service.ts` — connects to the broker, subscribes to topics, handles incoming messages, and publishes replies.
- `src/worker/mqtt/listeners/publish.worker.listener.ts` — forwards MQTT publication EventEmitter events.
- `src/worker/mqtt/dto/mqtt.dto.ts` — validates MQTT auth, ACL, status, and attribute request payloads.

## Open Questions

None.
