<!-- source: src/mqtt/**/*.ts | last-verified: b52babb -->

# Mqtt

## Overview

The Mqtt module connects the NestJS backend to the Mosquitto broker and dispatches incoming device traffic into telemetry, attribute, RPC, and status workflows. It subscribes to shared and response topics, applies MQTT message validation and rate-limit checks, and publishes outbound broker payloads from shared application events.

## Public API

Exports `MqttService`.

- `MqttService.publish(topic, payload)` publishes a string payload to an MQTT topic when the broker client is available.
- `MqttService.handleIncomingMessage(topic, payload)` validates and dispatches one incoming MQTT message.
- `PublishMqttListener.publish(topic, data)` listens for the shared MQTT publication event and forwards it to `MqttService`.
- This module declares no HTTP controllers.

## Dependencies

- **Internal**: [Devices](./Devices.md), [Attributes](./Attributes.md), [Telemetry](./Telemetry.md), [Rpc](./Rpc.md), [RateLimit](./RateLimit.md).
- **External**: Mosquitto, the `mqtt` npm package, Nest event emitter, and Nest Config.
- **Injected providers**: `ConfigService`, `DeviceService`, `TelemetryService`, `RpcService`, `RateLimitService`, and `AttributeService`.

## Data Model

- The broker connection target is the internal `mqtt://mosquitto:1883` service URL.
- Device topics use the `v1/devices` prefix.
- Supported MQTT scopes are `telemetry`, `attributes`, and `rpc`; device permission actions include read, write, read/write, and subscribe.
- Shared subscriptions use broker shared-subscription groups for telemetry and client attribute ingestion.
- Incoming telemetry and client attribute payloads must be plain JSON objects; RPC and status responses are passed to their respective handlers as strings.

## Environment Variables

| Name                    | Required | Default | Purpose                              |
| ----------------------- | -------- | ------- | ------------------------------------ |
| `MQTT_BACKEND_USERNAME` | yes      | none    | MQTT broker authentication username. |
| `MQTT_BACKEND_PASSWORD` | yes      | none    | MQTT broker authentication password. |

## Gotchas

- Topic routing requires at least four path segments before a message is considered dispatchable.
- Status responses are identified by the `status/response` topic segment and forward the request ID and payload to `DeviceService`.
- Device-scoped telemetry and attribute topics require a valid UUID token and a resolvable device cache entry.
- Telemetry and client attribute payloads are parsed as JSON and ignored when they are not plain objects.
- Inbound telemetry and attribute messages are passed through the rate-limit service before persistence.
- Two-way RPC responses are handled only when the topic structure contains the expected response segment and RPC ID.
- MQTT subscriptions use QoS 1 and shared consumer groups for telemetry and attribute ingestion.
- Broker publication is a no-op while the MQTT client is unavailable.
- Broker connection options include a clean session, bounded connection timeout, credentials, and automatic reconnection.

## File Map

- `src/mqtt/mqtt.module.ts` — registers MQTT providers and imports device, attribute, telemetry, RPC, and rate-limit modules.
- `src/mqtt/mqtt.service.ts` — connects to Mosquitto, subscribes to topics, dispatches incoming messages, and publishes payloads.
- `src/mqtt/listeners/publish.listener.ts` — forwards shared MQTT publication events to `MqttService`.
- `src/mqtt/constants/mqtt.data.ts` — defines MQTT scopes and device permission actions.

## Open Questions

_None._
