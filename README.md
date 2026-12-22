# TNexus

TNexus is an IoT platform for managing devices, attributes, telemetry, events, dashboards, MQTT communication, and rule-based automation.

## Highlights

- JWT authentication, authorization, account management, and password recovery
- Device ownership, status tracking, attributes, and telemetry
- Real-time events, dashboards, and WebSocket updates
- MQTT device communication, RPC, rules, and queued background work
- Redis-backed caching, queues, pub/sub, distributed coordination, and rate limiting
- PostgreSQL with TimescaleDB, Caddy routing, Docker Compose deployment, and health checks

## Technology

| Area             | Technology                                     |
| ---------------- | ---------------------------------------------- |
| Frontend         | Vue 3.5, Vite 8, TypeScript, Pinia, Vue Router |
| Backend          | NestJS 11, TypeScript, Node.js 22              |
| Database         | PostgreSQL 16 with TimescaleDB                 |
| Cache and queues | Redis 8.2, BullMQ                              |
| Messaging        | Eclipse Mosquitto MQTT broker                  |
| Web access       | Caddy, REST API, Swagger, WebSockets           |
| Runtime          | Docker Compose                                 |

## Architecture

```mermaid
flowchart LR
    Browser[Vue 3 frontend]
    Device[IoT devices]
    Caddy[Caddy]
    API[NestJS API]
    Worker[NestJS worker]
    PG[(PostgreSQL / TimescaleDB)]
    Redis[(Redis: cache, pub/sub, queues)]
    RedisTelemetry[(Redis: telemetry buffer and cache)]
    MQTT[Mosquitto broker]

    Browser -->|HTTP /api/v1| Caddy --> API
    Browser <-->|WebSocket /ws/v1| Caddy <-->|WebSocket proxy| Worker
    Device <-->|MQTT telemetry, attributes, RPC| MQTT
    MQTT -->|auth, ACL, status callbacks| Worker
    Worker --> MQTT
    API --> PG
    Worker --> PG
    API <--> Redis
    Worker <--> Redis
    API --> RedisTelemetry
    Worker <--> RedisTelemetry
```

The API process serves REST endpoints and Swagger. The worker process handles MQTT callbacks, WebSockets, queues, scheduled tasks, email, and RPC. Telemetry buffering and its cache use a dedicated Redis instance; shared application state uses the general Redis instance. See [Architecture](docs/architecture.md) for request flows and process responsibilities, and the [entity relationship diagram](docs/ERD.drawio.svg) for the database model.

## Local Setup

Requirements:

- Docker Engine with Docker Compose
- Git

From the project root, create local environment files:

```bash
cp .env.example .env
cp backend-nestjs/.env.example backend-nestjs/.env
cp frontend-vuejs/.env.example frontend-vuejs/.env
```

Replace the example credentials and secrets before using the application. Docker builds and development volumes install dependencies inside the containers, so package installation on the host is not required.

Start the complete stack:

```bash
docker compose up -d --build
```

Local endpoints:

| Service        | Default address                  |
| -------------- | -------------------------------- |
| Frontend       | `http://localhost:8080`          |
| REST API       | `http://localhost:3000/api/v1`   |
| Swagger        | `http://localhost:3000/api/docs` |
| WebSocket      | `ws://localhost:4000/ws/v1`      |
| PostgreSQL     | `localhost:5432`                 |
| Redis          | `localhost:6379`                 |
| MQTT TCP       | `localhost:1883`                 |
| MQTT WebSocket | `localhost:9001`                 |

Ports can be changed with the variables in `.env`.

## Development Commands

```bash
docker compose logs -f backend worker frontend
```

```bash
docker compose exec worker yarn migration:run
```

To run the backend unit suite from the host:

```bash
cd backend-nestjs
npx jest --ci --silent --testPathIgnorePatterns='/test/'
```

## Testing

The backend Jest suite discovers `*.spec.ts` files under `backend-nestjs/src`. The repository also includes optional k6 smoke, IoT workload, fixed-rate, and stress scripts. Unit tests and k6 commands are documented in [Testing](docs/testing.md).

Do not use production credentials or run stress profiles against production without an approved test plan.

## Production Deployment

Production deployment uses `.github/workflows/deploy.yml`, `docker-compose.prod.yml`, Docker images in GHCR, and a restricted SSH deploy user.

The workflow:

1. Runs backend unit tests.
2. Builds and pushes backend, frontend, and Mosquitto images.
3. Copies the production configuration to `/opt/TNexus`.
4. Logs in to GHCR and pulls the images.
5. Recreates changed Compose containers.
6. Waits for PostgreSQL and runs `migration:run:prod`.
7. Prunes unused images and prints Compose status.

Required GitHub Actions secrets are listed in [Operations](docs/operations.md):

- `VPS_HOST`
- `VPS_PORT`
- `VPS_USER`
- `VPS_SSH_KEY`
- `GHCR_PAT`

For production hosts, configure `/opt/TNexus/.env`, `/opt/TNexus/backend-nestjs/.env`, and `/opt/TNexus/frontend-vuejs/.env`. Do not commit real secrets.

## Documentation

| Topic                       | Link                                                           |
| --------------------------- | -------------------------------------------------------------- |
| Documentation index         | [docs/README.md](docs/README.md)                               |
| Architecture                | [docs/architecture.md](docs/architecture.md)                   |
| Features                    | [docs/features.md](docs/features.md)                           |
| Operations                  | [docs/operations.md](docs/operations.md)                       |
| Testing                     | [docs/testing.md](docs/testing.md)                             |
| Backend conventions         | [docs/CONVENTIONS.md](docs/CONVENTIONS.md)                     |
| WebSocket protocol          | [docs/websocket.md](docs/websocket.md)                         |
| Entity relationship diagram | [docs/ERD.drawio.svg](docs/ERD.drawio.svg)                     |
| Dashboard custom HTML       | [docs/dashboard-custom-html.md](docs/dashboard-custom-html.md) |
| MQTT guide                  | [docs/mqtt-guide.md](docs/mqtt-guide.md)                       |
| Transport API               | [docs/transport-api.md](docs/transport-api.md)                 |

## Backend Modules

| Module         | Documentation                                            |
| -------------- | -------------------------------------------------------- |
| Attributes     | [docs/backend/Attributes.md](docs/backend/Attributes.md) |
| Authentication | [docs/backend/Auth.md](docs/backend/Auth.md)             |
| Dashboards     | [docs/backend/Dashboard.md](docs/backend/Dashboard.md)   |
| Devices        | [docs/backend/Devices.md](docs/backend/Devices.md)       |
| Events         | [docs/backend/Events.md](docs/backend/Events.md)         |
| MQTT           | [docs/backend/Mqtt.md](docs/backend/Mqtt.md)             |
| Queue          | [docs/backend/Queue.md](docs/backend/Queue.md)           |
| Rate limiting  | [docs/backend/RateLimit.md](docs/backend/RateLimit.md)   |
| Redis          | [docs/backend/Redis.md](docs/backend/Redis.md)           |
| RPC            | [docs/backend/Rpc.md](docs/backend/Rpc.md)               |
| Rules          | [docs/backend/Rules.md](docs/backend/Rules.md)           |
| Telemetry      | [docs/backend/Telemetry.md](docs/backend/Telemetry.md)   |
| Users          | [docs/backend/Users.md](docs/backend/Users.md)           |
| Worker         | [docs/backend/Worker.md](docs/backend/Worker.md)         |
