<!-- source: backend-nestjs/src/worker/websockets/** | frontend-vuejs/src/composables/useWebSocket.ts | last-verified: unverified -->

# WebSocket Client Guide

## Overview

TNexus provides one WebSocket connection for real-time event, telemetry, and attribute updates. Clients authenticate by sending an access JWT in a `subscribe` message. The worker verifies the token and associates each channel subscription with the user ID in that token. For the worker implementation, see [Worker WebSocket](backend/Worker.Websocket.md).

## Connection

| Environment/configuration          | URL                                         |
| ---------------------------------- | ------------------------------------------- |
| Production default in the frontend | `wss://ws.thuchl.io.vn/ws/v1`               |
| Local frontend example             | `ws://localhost:4000/ws/v1` (`VITE_WS_URL`) |
| Worker listener                    | Port `3001`, path `/ws/v1`                  |

The production Caddy host `ws.thuchl.io.vn` proxies to `worker:3001`. Configure `VITE_WS_URL` at frontend build time to use another endpoint. See [operations](operations.md) for deployment routing and frontend environment configuration.

## Client messages

Messages use a JSON envelope with an `event` name and `data` payload.

| Event         | Required `data` fields        | Server response / behavior                                                                                                                                                                                                                                                                                                                                    |
| ------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subscribe`   | `channel`, `jwt` (access JWT) | Verifies the JWT and registers the channel under the JWT user ID. On success sends `{ "event": "subscribed", "clientId": "<CHANNEL>:<userId>" }`.                                                                                                                                                                                                             |
| `unsubscribe` | `channel`                     | Removes this connection from that channel/user room using the user ID saved when the connection authenticated. On success sends `{ "event": "unsubscribed", "clientId": "<CHANNEL>:<userId>" }`; when `channel` is missing or the client is unverified sends `{ "event": "unsubscription-failed", "message": "missing channel field or unverified client" }`. |
| `refresh`     | `refreshJwt`                  | Rotates tokens and, on success, sends `{ "event": "refreshed", "accessToken": "…", "refreshToken": "…" }`. The client should replace both stored tokens and re-subscribe using the new access token.                                                                                                                                                          |

Subscribe separately to each desired channel. An invalid or unknown subscription is ignored by the current handler; clients should handle connection closure and reconnect as needed.

## Channels and pushed messages

| Channel            | Pushed event/payload                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TELEMETRY`        | Event name `TELEMETRY:UPDATE`; includes `deviceId`, `scope`, metric `data`, and millisecond `timestamp`.                                                                                                                       |
| `CLIENT-ATTRIBUTE` | `CLIENT-ATTRIBUTE:UPDATE` or `CLIENT-ATTRIBUTE:DELETE`; includes `deviceId`, `scope`, `data`, and millisecond `timestamp`. For deletion, `data` is the list of deleted keys.                                                   |
| `SERVER-ATTRIBUTE` | `SERVER-ATTRIBUTE:UPDATE` or `SERVER-ATTRIBUTE:DELETE`; same payload shape as client attributes.                                                                                                                               |
| `SHARED-ATTRIBUTE` | `SHARED-ATTRIBUTE:UPDATE` or `SHARED-ATTRIBUTE:DELETE`; same payload shape as client attributes.                                                                                                                               |
| `EVENT`            | Event name `EVENT:<type>`; `data` contains `message` and `detail`, with an event `timestamp`. Types currently include `DEVICE_ONLINE`, `DEVICE_OFFLINE`, `RULE_TRIGGERED`, `ALARM_RAISED`, `USER_CREATED`, and `USER_DELETED`. |

A device ID is included in telemetry/attribute pushes; it is not supplied in a `subscribe` message. Backend publishers fan these messages out to the device's owner user IDs. Event updates are also targeted to the relevant user IDs.

## Dependencies

- The worker WebSocket gateway verifies access JWTs through the auth service and uses Redis pub/sub to receive messages from the backend.
- Telemetry, attribute, and event services publish channel messages to Redis; the worker relays them to connected clients subscribed to matching user rooms.

## Data Model

A subscription room is keyed by `channel:userId`. The worker derives `userId` from the verified access JWT; Redis broadcast messages carry a list of target user topics and a serialized payload. Supported channel names are fixed to the five entries above.

## Environment Variables

| Name                   | Used by        | Default                       | Purpose                                                                             |
| ---------------------- | -------------- | ----------------------------- | ----------------------------------------------------------------------------------- |
| `MAX_WEBSOCKET_CLIENT` | Worker         | `500`                         | Maximum tracked channel/user rooms used by the gateway's connection-capacity check. |
| `VITE_WS_URL`          | Frontend build | `wss://ws.thuchl.io.vn/ws/v1` | WebSocket endpoint; local example is `ws://localhost:4000/ws/v1`.                   |

## Gotchas

- A connection must subscribe with a valid access JWT within 5 seconds or the worker closes it with code `4001`. Expired access tokens also close the connection with code `4001`.
- The worker pings clients every 30 seconds and terminates connections that fail the heartbeat check. At capacity, it closes new connections with code `1013`.
- The frontend reconnects with exponential backoff (up to 30 seconds), then subscribes to its active channels again.
- `unsubscribe` identifies the user from the authenticated connection; clients should send only the `channel` and must have successfully subscribed/authenticated first. Invalid requests receive `unsubscription-failed` with a reason message.
- The registered gateway callbacks currently accept subscriptions after JWT verification without an additional per-channel authorization check. Backend publishers target owner user IDs, but review this boundary before exposing more channels or changing the fan-out model.
- Invalid refresh-token errors are caught and logged server-side without a client-facing failure response. This is intentional to avoid exposing refresh-token validity to potential attackers.

## File Map

- [WebSocket worker service](../backend-nestjs/src/worker/websockets/websocket.service.ts) — connection handling, JWT verification, subscriptions, refresh, heartbeat, and broadcast.
- [Base channel gateway](../backend-nestjs/src/worker/websockets/abstracts/websocket.gateway.ts) — Redis subscription and channel fan-out.
- [Channel gateways](../backend-nestjs/src/worker/websockets/gateway/) — event, telemetry, and attribute payload shaping.
- [WebSocket types](../backend-nestjs/src/worker/websockets/constants/websocket.data.ts) — client-message types and channel names.
- [Frontend WebSocket composable](../frontend-vuejs/src/composables/useWebSocket.ts) — browser connection and message handling.
- [WebSocket module notes](backend/Worker.Websocket.md) — worker module dependencies and implementation details.
