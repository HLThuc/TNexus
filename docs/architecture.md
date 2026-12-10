<!-- source: backend-nestjs/src/{app.module.ts,main.ts,worker.ts,worker/worker.module.ts,**/*.ts} | docker-compose.yml | last-verified: e38e6df -->

# Architecture

## System Diagram

```mermaid
flowchart LR
    Browser[Vue 3 frontend]
    Caddy[Caddy]
    API[NestJS API process]
    Worker[NestJS worker process]
    PG[(PostgreSQL / TimescaleDB)]
    Redis[(Redis cache and pub/sub)]
    MQTT[Mosquitto broker]
    Device[IoT devices]

    Browser -->|HTTP /api/v1| Caddy
    Caddy --> API
    Browser <-->|WebSocket /ws/v1| Worker
    Device -->|MQTT telemetry / attributes / RPC| MQTT
    MQTT -->|auth, ACL, status callbacks| Worker
    API --> PG
    Worker --> PG
    API <--> Redis
    Worker <--> Redis
    Worker --> MQTT
    API -->|MQTT publish events| Redis
```

## Main Request Flows

**HTTP API:** client → Caddy → NestJS API on port `3456` internally → global validation/CORS → controller → service → PostgreSQL or Redis. Protected routes use the JWT Passport guard, ownership/rate-limit guards, and the `/api/v1` prefix. Swagger is exposed at `/api-docs`.

**Device telemetry:** device → Mosquitto → Mosquitto plugin callback on the worker → device/auth checks → telemetry, cache, batch, rule, event, and WebSocket processing.

**WebSocket:** browser → worker WebSocket gateway on port `3001`/`/ws/v1` → JWT verification and channel authorization → Redis-backed subscriptions or broadcasts.

**Background work:** API and worker emit/listen for Nest events and BullMQ queues. The worker owns scheduled tasks, email, MQTT/RPC handling, queue consumers, and WebSocket delivery.

## Cross-Cutting Concerns

| Concern            | Implementation                                                                                  | Evidence                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Authentication     | JWT access/refresh secrets, Passport JWT strategy, refresh/logout services                      | `backend-nestjs/src/auth/`                                                              |
| Authorization      | Device ownership plus user/device/IP rate-limit guards                                          | `backend-nestjs/src/devices/guards/`, `backend-nestjs/src/rate-limit/`                  |
| Cache and pub/sub  | `ioredis` clients, Redis hashes, channels, subscriptions, distributed-lock utilities            | `backend-nestjs/src/redis/`, `backend-nestjs/src/shared/utils/distributed-lock.util.ts` |
| Events             | Nest EventEmitter listeners connect domain actions to queue, MQTT, and event persistence        | `backend-nestjs/src/events/`, `backend-nestjs/src/queue/listeners/`                     |
| Queues             | BullMQ services and workers process rules, email, RPC, and scheduled jobs                       | `backend-nestjs/src/queue/`, `backend-nestjs/src/worker/queue/`                         |
| Real-time delivery | Worker WebSocket gateway publishes Redis-backed client updates                                  | `backend-nestjs/src/worker/websockets/`                                                 |
| MQTT security      | Mosquitto callbacks validate backend credentials, client identity, topic ACL, and device status | `backend-nestjs/src/worker/mqtt/mqtt.worker.controller.ts`                              |

## Process and Module Map

| Runtime  | Entry point                    | Responsibilities                                          |
| -------- | ------------------------------ | --------------------------------------------------------- |
| API      | `backend-nestjs/src/main.ts`   | REST API, Swagger, validation, CORS, data access          |
| Worker   | `backend-nestjs/src/worker.ts` | MQTT callbacks, WebSockets, queues, schedules, email, RPC |
| Frontend | `frontend-vuejs/src/main.ts`   | Vue app, Pinia, router                                    |

| Module group | Backend areas                                                           |
| ------------ | ----------------------------------------------------------------------- |
| Core         | users, auth, devices, attributes, telemetry, dashboards                 |
| Integration  | mqtt, rpc, events, redis, queue, rate-limit                             |
| Worker       | mqtt, devices, attributes, users, tasks, queues, RPC, email, WebSockets |
