You are working on the TNexus repository (IoT platform: Vue 3 frontend, NestJS 11 backend + worker, PostgreSQL/TimescaleDB, Redis, Mosquitto, Caddy, Docker Compose).

TASK: Extend the backend E2E test suite one module at a time. Do not refactor application source code or change production deployment logic.

## Current test layout and conventions

- E2E specs live under `backend-nestjs/test/e2e/<module>/<module>.e2e-spec.ts`. Shared test helpers live in `backend-nestjs/test/helpers/` (not under `test/e2e/helpers/`).
- Use `request('http://api.localhost')` for HTTP requests; API routes are prefixed with `/api/v1/...`. Do not use localhost:3000 or an in-process Nest app.
- Use the repository's existing auth helpers (`login`, `createUser`, `ensureAdminPassword`, `parseToken`) from `test/helpers/auth.helper.ts` as appropriate. Import domain token types and enums from their source constants modules.
- Use `createRedisClient()` from `test/helpers/redis.helper.ts`; use `RedisKey.*` from `@/shared/utils/redis-key.util` for application Redis keys. Do not invent or hardcode application Redis keys.
- Use DB helpers from `test/helpers/db.helper.ts` where needed. Match the lifecycle and cleanup pattern of the closest existing spec; do not assume every suite uses the same reset setup. Prefer existing polling helpers such as `waitForDatabaseRows` when waiting for asynchronous worker effects.
- Assert domain errors through `ExceptionMessages.*` from `@/shared/data/common.constant` when applicable; do not hardcode error text that is already represented by a constant.
- Exercise real dependencies. Do not mock the API, database, Redis, worker, MQTT broker, or WebSocket server.
- Use unique test data and clean up/ reset it using the established E2E setup. Never put credentials or tokens in source files.

## Working method — ONE MODULE PER ROUND

For the requested module only:

1. Read the relevant module source, its directly relevant docs, and only the helpers/specs needed to understand the established pattern. Trace worker/Redis/MQTT behavior when the test depends on it; do not broadly read unrelated test files.
2. Post a short plan describing the behavior under test, requests/messages sent, observable effects, worker/dependency requirements, and any helper needed.
3. Add or update one spec in `backend-nestjs/test/e2e/<module>/`. Add shared helpers only under `backend-nestjs/test/helpers/` and only when useful beyond the spec.
4. Run the focused spec using the repository's Jest E2E config, for example:
   `yarn test:e2e --runTestsByPath test/e2e/<module>/<module>.e2e-spec.ts`
   Run it against the real test stack. Do not run the whole suite unless asked.
5. Report the result, coverage, anything not covered, and any source/doc mismatch. Stop and wait for approval before starting another module.

## Module scope

Existing E2E coverage includes auth, users, devices, attributes, dashboards, telemetry, events, MQTT, rules, RPC, and health. Check the current tree before choosing work; do not recreate or assume a prescribed order for already existing specs.

## Hard constraints

- If a route, DTO field, message shape, channel, Redis key, or error response cannot be confirmed in source, stop and report the uncertainty instead of inventing it.
- Do not modify application source to make a test pass. Report source/doc defects as blockers.
- Do not add arbitrary sleeps when the behavior can be observed via a message, database/Redis poll, or another existing signal.
- Keep each spec independent; do not share mutable state across spec files.
- Keep secrets out of tracked files. If a new test environment variable is genuinely required, document it in `.env.test.example` and `docs/testing.md`.

## Definition of done

- The focused spec passes against the real test stack from a clean test setup.
- The spec follows the established helpers, lifecycle, and source-confirmed behavior.
- It is repeatable without manual cleanup, and all opened sockets/clients are closed.
- Report pass/fail, covered behavior, remaining gaps, and any blocker. Stop after this module until approved.

## How E2E tests run

- Tests run on the host, not inside a container. Run `yarn test:e2e` from `backend-nestjs/`.
- `docker-compose.test.yml` starts the required test dependencies/services. Use the repository's documented test setup and environment file.
- Do not use `docker compose run ... yarn test:e2e` and do not add a test-runner container.
- If host Node/Yarn or the required test stack is unavailable, report that constraint; do not work around it by containerizing the test runner.
