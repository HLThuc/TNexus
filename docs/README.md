<!-- source: README.md | docker-compose.yml | backend-nestjs/package.json | frontend-vuejs/package.json | last-verified: e38e6df -->

# TNexus Documentation

TNexus is an IoT platform for managing devices, attributes, telemetry, events, dashboards, MQTT communication, and rule-based automation.

## Tech Stack

| Area           | Technology                                        |
| -------------- | ------------------------------------------------- |
| Backend        | NestJS 11, TypeScript, Node.js                    |
| Frontend       | Vue 3, Vite, TypeScript, Pinia, Vue Router        |
| Database       | PostgreSQL 16 with TimescaleDB                    |
| Cache / queues | Redis 7.4 / BullMQ                                |
| Messaging      | Eclipse Mosquitto MQTT broker                     |
| Infrastructure | Docker Compose, Caddy                             |
| Worker         | NestJS process entry point with WebSocket support |

## Run Locally

From the project root, create the environment files used by Compose and the applications:

```bash
cp .env.example .env
cp backend-nestjs/.env.example backend-nestjs/.env
cp frontend-vuejs/.env.example frontend-vuejs/.env
```

Replace the example values in all three `.env` files, especially secrets and credentials. The Dockerfiles install project dependencies while building the backend and frontend images, so do not install packages on the host first.

```bash
docker compose up -d --build
```

```bash
docker compose exec backend yarn test
```

```bash
docker compose logs -f backend worker frontend
```

Local defaults are exposed through Docker Compose: frontend `8080`, backend `3000`, WebSocket `4000`, PostgreSQL `5432`, Redis `6379`, and Mosquitto `1883`/`9001`, subject to environment overrides.

## Documentation

| Topic                       | Link                                                 |
| --------------------------- | ---------------------------------------------------- |
| Project README              | [../README.md](../README.md)                         |
| Backend conventions         | [CONVENTIONS.md](CONVENTIONS.md)                     |
| Entity relationship diagram | [ERD.drawio](ERD.drawio)                             |
| Dashboard custom HTML       | [dashboard-custom-html.md](dashboard-custom-html.md) |
| Documentation specification | [doc-spec.md](doc-spec.md)                           |

## Backend Modules

| Module        | Documentation                                  |
| ------------- | ---------------------------------------------- |
| Attributes    | [backend/Attributes.md](backend/Attributes.md) |
| Auth          | [backend/Auth.md](backend/Auth.md)             |
| Dashboards    | [backend/Dashboard.md](backend/Dashboard.md)   |
| Devices       | [backend/Devices.md](backend/Devices.md)       |
| Events        | [backend/Events.md](backend/Events.md)         |
| Local cache   | [backend/LocalCache.md](backend/LocalCache.md) |
| MQTT          | [backend/Mqtt.md](backend/Mqtt.md)             |
| Queue         | [backend/Queue.md](backend/Queue.md)           |
| Rate limiting | [backend/RateLimit.md](backend/RateLimit.md)   |
| Redis         | [backend/Redis.md](backend/Redis.md)           |
| RPC           | [backend/Rpc.md](backend/Rpc.md)               |
| Rules         | [backend/Rules.md](backend/Rules.md)           |
| Telemetry     | [backend/Telemetry.md](backend/Telemetry.md)   |
| Users         | [backend/Users.md](backend/Users.md)           |
| Worker        | [backend/Worker.md](backend/Worker.md)         |
