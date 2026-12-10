<!-- source: backend-nestjs/src/worker/websockets/**/*.ts | last-verified: unverified -->

# Worker Websocket

## Overview

The Worker WebSocket submodule exposes a `ws` gateway for authenticated subscriptions, receives Redis fan-out messages, and broadcasts telemetry, events, and attribute updates to subscribed users/topics. See the [WebSocket Client Guide](../websocket.md) for the client protocol and message shapes.

## Public API

- WebSocket gateway: port `3001`, path `/ws/v1`.
- `subscribe` message — verifies the access JWT, runs the registered channel callback, then joins a channel/user room. Current channel callbacks accept subscriptions without additional per-channel authorization checks.
- `unsubscribe` message — removes a client from a channel/topic room.
- `refresh` message — refreshes an authenticated client JWT and updates token-expiry timers; successful refreshes return the new token pair.

## Dependencies

- **Internal**: [Auth](./Auth.md), [Devices](./Devices.md), [Redis](./Redis.md), [Events](./Events.md), [Telemetry](./Telemetry.md), and [Attributes](./Attributes.md).
- **External**: Redis subscriptions and the `ws` WebSocket server.
- **Injected providers**: `WebsocketService`, telemetry, event, and client/server/shared-attribute gateway providers.

## Data Model

- Channels include `TELEMETRY`, `EVENT`, `CLIENT-ATTRIBUTE`, `SERVER-ATTRIBUTE`, and `SHARED-ATTRIBUTE`.
- A room ID combines the channel and the user ID derived from the verified JWT.
- Redis broadcast payloads contain target topics and a serialized payload.
- Subscription responses report `subscribed` and `unsubscribed`; invalid unsubscribe requests report `unsubscription-failed` with a message. Successful token rotation reports `refreshed`.

## Environment Variables

| Name                   | Required | Default | Purpose                                       |
| ---------------------- | -------- | ------- | --------------------------------------------- |
| `MAX_WEBSOCKET_CLIENT` | no       | `500`   | Maximum number of tracked subscription rooms. |

## Gotchas

- New connections receive an authentication handshake timeout.
- Subscription JWTs are verified before the channel callback runs. Current callback implementations accept any valid JWT for their registered channel and add no channel-specific authorization check.
- `unsubscribe` requires `channel` and uses the user ID saved on the authenticated connection; the payload no longer needs a `topic` field. Missing channel or an unverified connection receives `unsubscription-failed`.
- Clients receive a token-expiry timer and are closed when the verified JWT expires.
- Heartbeats ping clients and terminate inactive clients.
- Disconnect cleanup removes clients from every subscribed room.
- Redis `DELETE-TOPIC` closes subscriptions belonging to a deleted user and removes those subscriptions.
- Gateway classes validate Redis payloads and broadcast them to all matching channel/topic rooms.
- Attribute and telemetry gateways can transform domain payloads into channel-specific event messages.

## File Map

- `src/worker/websockets/websocket.module.ts` — registers WebSocket and Redis gateway dependencies.
- `src/worker/websockets/websocket.service.ts` — implements gateway connection, authentication, subscription, refresh, heartbeat, and broadcast behavior.
- `src/worker/websockets/abstracts/websocket.gateway.ts` — defines shared Redis subscription and publish behavior for channel gateways.
- `src/worker/websockets/constants/websocket.data.ts` — defines WebSocket clients, payloads, channels, and Redis broadcast types.
- `src/worker/websockets/constants/websocket.dto.ts` — validates Redis WebSocket broadcast payloads.
- `src/worker/websockets/gateway/telemetry.gateway.ts` — broadcasts telemetry updates.
- `src/worker/websockets/gateway/event.gateway.ts` — broadcasts event updates.
- `src/worker/websockets/gateway/client-attribute.gateway.ts` — broadcasts client-attribute updates.
- `src/worker/websockets/gateway/server-attribute.gateway.ts` — broadcasts server-attribute updates.
- `src/worker/websockets/gateway/shared-attribute.gateway.ts` — broadcasts shared-attribute updates.

## Open Questions

None.
