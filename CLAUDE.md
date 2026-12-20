# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

TNexus is a containerized IoT platform. The root Docker Compose files coordinate the Vue frontend, NestJS API and worker, PostgreSQL/TimescaleDB, Redis, Mosquitto, and Caddy. For local setup and service endpoints, follow the root [README.md](README.md); keep credentials in local environment files, not source control.

## Architecture

- `backend-nestjs/src/main.ts` starts the API process; `app.module.ts` composes REST-facing domain modules. Controllers validate and route HTTP requests to services, which use PostgreSQL/TypeORM and Redis where appropriate.
- `backend-nestjs/src/worker.ts` starts a separate NestJS worker using `worker/worker.module.ts`. Worker modules own MQTT callbacks, WebSocket delivery, queue consumers, scheduled tasks, email, and RPC. API and worker share database and Redis infrastructure, and coordinate through Nest events, Redis pub/sub, MQTT, and BullMQ. Trace both processes when following an asynchronous feature.
- `backend-nestjs/src/database/` contains the TypeORM data source, migrations, and seeds. `backend-nestjs/src/` is organized primarily by domain; many domains have separate API and worker modules.
- `frontend-vuejs/src/main.ts` wires the Vue app, Pinia, and Vue Router. Views and components use services for backend communication and stores for client state; see `frontend-vuejs/src/router/`, `src/services/`, and `src/stores/` for the corresponding flow.
- The API is exposed under `/api/v1`; Swagger is at `/api/docs`. WebSocket protocol and process responsibilities are documented in [docs/architecture.md](docs/architecture.md) and [docs/websocket.md](docs/websocket.md).
- Domain-specific backend behavior is documented in `docs/backend/`. Before editing documentation under `docs/`, read [docs/CONVENTIONS.md](docs/CONVENTIONS.md), which defines required structure and verification rules.

## Commands

Run package commands from the relevant package directory. The repository uses Yarn in backend scripts and Docker workflows; frontend scripts are also available through npm.

### Full local stack

See [README.md](README.md) for environment-file setup. Then from the repository root:

```bash
docker compose up -d --build
docker compose logs -f backend worker frontend
docker compose exec worker yarn migration:run
```

### Backend (`backend-nestjs/`)

```bash
yarn build
yarn start:dev
yarn start:worker:dev
yarn lint
yarn test
npx jest telemetry/telemetry.service.spec.ts --forceExit --ci --silent
yarn test:e2e
```

Jest unit specs are `src/**/*.spec.ts`; the example single-spec path is relative to `src` (Jest `rootDir`). E2E tests use real infrastructure: follow [docs/testing.md](docs/testing.md) for required `.env.test` files and test Docker services before running them. Never use the test reset/seeding runner against production.

### Frontend (`frontend-vuejs/`)

```bash
npm run dev
npm run build
npm run type-check
npm run lint
```

The package lint scripts use `--fix`, so they may modify files. `npm run build` runs type-check and the Vite production build.

## Validation and database changes

- Use the focused Jest spec for backend changes, then run the broader unit suite when practical. For test coverage and k6 workflows, use [docs/testing.md](docs/testing.md).
- TypeORM migrations are in `backend-nestjs/src/database/migrations/`. Local migration commands are defined in `backend-nestjs/package.json`; production migration execution uses the compiled data source.
- Changes to telemetry, attributes, MQTT, queues, rules, or WebSockets may cross API/worker boundaries and shared Redis/Postgres state; inspect the relevant worker module and event/queue listeners as well as the HTTP service.
