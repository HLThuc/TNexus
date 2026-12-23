<!-- source: backend-nestjs/src/{app.module.ts,main.ts,worker.ts,worker/worker.module.ts,**/*.ts} | docker-compose.yml | last-verified: 642f8dd -->

# Architecture

## System Diagram

```mermaid
flowchart LR
    Browser[Vue 3 frontend]
    Caddy[Caddy]
    API[NestJS API process]
    Worker[NestJS worker process]
    PG[(PostgreSQL / TimescaleDB)]
    Redis[(Redis: cache, pub/sub, queues)]
    RedisTelemetry[(Redis telemetry: write buffer and cache)]
    MQTT[Mosquitto broker]
    Device[IoT devices]

    Browser -->|HTTP /api/v1| Caddy
    Caddy --> API
    Browser <-->|WebSocket /ws/v1| Caddy
    Caddy <-->|WebSocket proxy| Worker
    Device <-->|MQTT telemetry / attributes / RPC| MQTT
    MQTT -->|auth, ACL, status callbacks| Worker
    API --> PG
    Worker --> PG
    API <--> Redis
    Worker <--> Redis
    API --> RedisTelemetry
    Worker <--> RedisTelemetry
    Worker --> MQTT
```

## Main Request Flows

**HTTP API:** client → Caddy → NestJS API on port `3456` internally → global validation/CORS → controller → service → PostgreSQL or Redis. Protected routes use the JWT Passport guard, ownership/rate-limit guards, and the `/api/v1` prefix. Swagger is exposed at `/api/docs`.

**Device telemetry:** device → Mosquitto → Mosquitto plugin callback on the worker → device/auth checks → telemetry writes and processing. Telemetry buffering and related cache operations use the dedicated telemetry Redis instance; the worker later flushes telemetry batches to PostgreSQL and handles rule, event, and WebSocket processing.

**WebSocket:** browser → Caddy (`ws.thuchl.io.vn`) → worker WebSocket gateway on port `3001`/`/ws/v1` → JWT verification and channel authorization → Redis-backed subscriptions or broadcasts through the general Redis instance.

**Background work:** API and worker emit/listen for Nest events and BullMQ queues. The worker owns scheduled tasks, email, MQTT/RPC handling, queue consumers, and WebSocket delivery.

## Cross-Cutting Concerns

| Concern            | Implementation                                                                                                                                                            | Evidence                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication     | JWT access/refresh secrets, Passport JWT strategy, refresh/logout services                                                                                                | `backend-nestjs/src/auth/`                                                                                                                   |
| Authorization      | Device ownership plus user/device/IP rate-limit guards                                                                                                                    | `backend-nestjs/src/devices/guards/`, `backend-nestjs/src/rate-limit/`                                                                       |
| Cache and pub/sub  | General Redis handles shared cache, pub/sub, rate limits, locks, and BullMQ; dedicated telemetry Redis handles telemetry buffers and telemetry-specific cache operations. | `backend-nestjs/src/redis/`, `backend-nestjs/src/shared/configs/redis.config.ts`, `backend-nestjs/src/shared/utils/distributed-lock.util.ts` |
| Events             | Nest EventEmitter listeners connect domain actions to queue, MQTT, and event persistence                                                                                  | `backend-nestjs/src/events/`, `backend-nestjs/src/queue/listeners/`                                                                          |
| Queues             | BullMQ services and workers process rules, email, RPC, and scheduled jobs                                                                                                 | `backend-nestjs/src/queue/`, `backend-nestjs/src/worker/queue/`                                                                              |
| Real-time delivery | Worker WebSocket gateway publishes Redis-backed client updates                                                                                                            | `backend-nestjs/src/worker/websockets/`                                                                                                      |
| MQTT security      | Mosquitto callbacks validate backend credentials, client identity, topic ACL, and device status                                                                           | `backend-nestjs/src/worker/mqtt/mqtt.worker.controller.ts`                                                                                   |

## Process and Module Map

| Runtime  | Entry point                    | Responsibilities                                          |
| -------- | ------------------------------ | --------------------------------------------------------- |
| API      | `backend-nestjs/src/main.ts`   | REST API, Swagger, validation, CORS, data access          |
| Worker   | `backend-nestjs/src/worker.ts` | MQTT callbacks, WebSockets, queues, schedules, email, RPC |
| Frontend | `frontend-vuejs/src/main.ts`   | Vue app, Pinia, router                                    |

## Scaling Notes

- The API service can be scaled horizontally with the `BACKEND_REPLICAS` Compose setting; API replicas share PostgreSQL and Redis.
- Keep the worker at one instance. Its MQTT subscriptions and scheduled jobs are not configured for horizontal replicas.

| Module group | Backend areas                                                           |
| ------------ | ----------------------------------------------------------------------- |
| Core         | users, auth, devices, attributes, telemetry, dashboards                 |
| Integration  | mqtt, rpc, events, redis, queue, rate-limit                             |
| Worker       | mqtt, devices, attributes, users, tasks, queues, RPC, email, WebSockets |
