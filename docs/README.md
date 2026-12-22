<!-- source: README.md | docker-compose.yml | backend-nestjs/package.json | frontend-vuejs/package.json | last-verified: 642f8dd -->

# TNexus Documentation

TNexus is an IoT platform for managing devices, attributes, telemetry, events, dashboards, MQTT communication, and rule-based automation.

## Tech Stack

| Area           | Technology                                        |
| -------------- | ------------------------------------------------- |
| Backend        | NestJS 11, TypeScript, Node.js 22                 |
| Frontend       | Vue 3, Vite, TypeScript, Pinia, Vue Router        |
| Database       | PostgreSQL 16 with TimescaleDB                    |
| Cache / queues | Redis 8.2 / BullMQ                                |
| Messaging      | Eclipse Mosquitto MQTT broker                     |
| Infrastructure | Docker Compose, Caddy                             |
| Worker         | NestJS process for MQTT, WebSockets, and jobs     |

## Run Locally

From the project root, create environment files from the examples and replace example credentials and secrets with local values:

```bash
cp .env.example .env
cp backend-nestjs/.env.example backend-nestjs/.env
cp frontend-vuejs/.env.example frontend-vuejs/.env
docker compose up -d --build
```

Local default endpoints are frontend `http://localhost:8080`, REST API `http://localhost:3000/api/v1`, Swagger `http://localhost:3000/api/docs`, WebSocket `ws://localhost:4000/ws/v1`, PostgreSQL `localhost:5432`, Redis `localhost:6379`, and MQTT TCP/WebSocket `localhost:1883`/`localhost:9001`. Ports can be overridden through `.env`.

## Documentation

| Topic                       | Link                                                 |
| --------------------------- | ---------------------------------------------------- |
| Architecture                | [architecture.md](architecture.md)                   |
| Backend conventions         | [CONVENTIONS.md](CONVENTIONS.md)                     |
| Changelog                   | [changelog.md](changelog.md)                         |
| Dashboard custom HTML       | [dashboard-custom-html.md](dashboard-custom-html.md) |
| Documentation specification | [doc-spec.md](doc-spec.md)                           |
| Entity relationship diagram | [ERD.drawio.svg](ERD.drawio.svg)                     |
| Features                    | [features.md](features.md)                           |
| MQTT guide                  | [mqtt-guide.md](mqtt-guide.md)                       |
| Operations                  | [operations.md](operations.md)                       |
| Project README              | [../README.md](../README.md)                         |
| Testing                     | [testing.md](testing.md)                             |
| Transport API               | [transport-api.md](transport-api.md)                 |
| WebSocket protocol          | [websocket.md](websocket.md)                         |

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

## Worker Modules

- [Device](backend/Worker.Device.md)
- [Email](backend/Worker.Email.md)
- [MQTT](backend/Worker.Mqtt.md)
- [Queue](backend/Worker.Queue.md)
- [RPC](backend/Worker.Rpc.md)
- [Rules](backend/Worker.Rules.md)
- [Tasks](backend/Worker.Tasks.md)
- [Attributes](backend/Worker.Attributes.md)
- [WebSocket](backend/Worker.Websocket.md)
