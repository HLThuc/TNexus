You are working on the TNexus repository (IoT platform: Vue 3 frontend, NestJS 11 backend + worker, PostgreSQL/TimescaleDB, Redis BullMQ, Mosquitto MQTT, Caddy, Docker Compose).

TASK: Extend the backend E2E test suite, ONE MODULE AT A TIME. Do not refactor application source code. Do not touch production deployment logic.

The repo already has a working E2E pattern. The file below is the canonical example you MUST follow — same URL base, same helpers, same conventions, same assertion style:

[auth.e2e-spec.ts](auth/auth.e2e-spec.ts)
[devices.e2e-spec.ts](devices/devices.e2e-spec.ts)

## Non-negotiable conventions extracted from the example (follow exactly)

- HTTP base URL: `request('http://api.localhost')` — routes are prefixed with `/api/v1/...`. Do NOT use localhost:3000 or supertest against an in-process app.
- DB lifecycle: `resetDatabase(true)` in `beforeEach`, `resetDatabase(false)` + `closeDatabase()` in `afterAll`. Import from `../../helpers/db.helper`.
- Redis: use `createRedisClient()` from `../../helpers/redis.helper` and read/write state via `RedisKey.*` from `@/shared/utils/redis-key.util`. Never hardcode Redis key strings.
- Auth: parse JWTs with `parseToken<T>()` from `../../helpers/auth.helper`; import token payload types from `@/auth/constants/auth.data`.
- Error messages: assert against `ExceptionMessages.*` from `@/shared/data/common.constant`. Never hardcode English strings.
- Enums: import `UserRoleEnum`, `UserStatusEnum`, etc. from their `@/.../constants/*.data` modules.
- Async side effects (emails, queues, worker work): when the example uses `await sleep(...)` before asserting Redis/DB, do the same — but only when there is no better signal. Prefer polling helpers when the repo already provides one.
- Response assertions: `JSON.parse(response.text) as SomeType` with the actual response type imported from the module. Assert `status`/`statusCode` explicitly, and assert the full object shape with `expect.any(String)` etc. — not just `.toBeTruthy()`.
- Test data: unique per suite, re-runnable, cleaned up by `resetDatabase`.
- Tests must exercise real dependencies (real PG, real Redis, real Mosquitto). No mocking.

## Working method — MODULE BY MODULE, STOP AFTER EACH

Do NOT implement all modules in one go. For each module below, run this loop and STOP for review:

(a) Read the module's logic end-to-end before writing any test: - `backend-nestjs/src/<module>/` — controller, service, DTOs, guards, constants - The module's doc: `docs/backend/<Module>.md` - Any logic the module depends on inside `backend-nestjs/src/shared/`, `backend-nestjs/src/worker/`, `backend-nestjs/src/redis/`, `backend-nestjs/src/queue/` — trace it, don't guess - Existing E2E helpers under `backend-nestjs/test/e2e/helpers/` and reuse/extend them (do not duplicate logic)
(b) Post a short plan: endpoints hit, side effects asserted, which parts require the worker, which helpers you'll add/extend.
(c) Write ONE spec file: `backend-nestjs/test/e2e/<module>.e2e-spec.ts`.
(d) Run it: `yarn test:e2e --testPathPattern=<module>` (or the docker-compose.test.yml equivalent). Make it pass.
(e) Report: pass/fail, what's covered, what's not, any source/doc bugs found, and what you'd do next module.
(f) STOP and wait for my go-ahead before the next module.

## Module order (one per round, do not batch)

## Module order (one per round, do not batch)

1. users — CRUD via admin, role/status rules, parentId relationship, password handling (HTTP only). Note: `createUser` already goes into `auth.helper.ts` during the devices refactor — reuse it here, do not duplicate.
2. devices — CRUD, ownership rules, attribute set/get (HTTP only)
3. telemetry — POST telemetry, GET back, verify TimescaleDB rows via `db.helper`
4. events — create event via API, verify persisted; if it also flows via WS, note it for the ws round
5. mqtt — fake MQTT device using `mqtt.helper` (auth from env), publish telemetry/attributes, poll API until visible; assert worker handled it. Requires worker running.
6. events-ws — trigger event via API, assert WS client receives it. Requires worker. Add `ws.helper` if missing.
7. rules — create rule, trigger via telemetry (API or MQTT), assert the observable side effect the docs describe (event row / queue job / RPC call). Requires worker.
8. rpc — API-initiated RPC → fake MQTT device replies → API returns reply. Requires worker.
9. queue — assert BullMQ jobs enqueued/processed by inspecting Redis keys via `RedisKey.*` after a triggering action. Requires worker.
10. rate-limit — exhaust a limited endpoint, assert 429 and the exact `ExceptionMessages.*`, then reset via Redis helper.

## Hard constraints

- If a route, DTO field, Redis key, or error message is not visible in source, STOP and report — never invent.
- Do not modify application source. If a doc/source mismatch blocks a test, list it as a blocker instead of "fixing" it.
- Do not add `sleep()` where a Redis/DB/WS poll is possible; do not remove the example's `sleep()` pattern where there is genuinely no signal.
- Keep each spec self-contained; share only helpers and the seeded admin, never mutable state between spec files.
- If `docker-compose.test.yml` lacks the worker and a module needs it, update ONLY that file to add it, and mention it in the report.
- Never commit secrets. New env vars go into `.env.test.example` + `docs/testing.md`.

## Definition of done (per module)

- `yarn test:e2e --testPathPattern=<module>` passes from a clean `docker-compose.test.yml up`.
- Spec follows every convention listed above.
- Re-runnable with no manual cleanup (relies on `resetDatabase`).
- New helpers (if any) are added to `test/e2e/helpers/` with a short docblock, not inlined in the spec.
- Short report per the loop step (e).
- At the very end (after the LAST module is approved), update `docs/testing.md` with the full module list, required env vars, and how to run E2E locally + in CI; and add the CI job to `.github/workflows/deploy.yml` (or a separate `e2e.yml` if you justify it).

## Start now with ONLY module 1 (devices)

Post your plan (step b) first, then write `devices.e2e-spec.ts`, run it, and report. Do not start telemetry until I say go.

## How E2E tests run (do not deviate)

- Local dev + CI both run tests ON THE HOST, not inside a container.
- Command: `yarn test:e2e` from `backend-nestjs/`.
- Dependencies (PG, Redis, Mosquitto, API, worker) are started by
  `docker-compose.test.yml` and reachable at `http://api.localhost` etc.
- Do NOT run `docker compose ... run ... yarn test:e2e`. Do NOT add
  test-runner services to docker-compose.test.yml.
- If host lacks Node/yarn, tell me — do not work around it by containerizing.
