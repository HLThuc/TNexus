<!-- source: backend-nestjs/package.json | backend-nestjs/src/**/*.spec.ts | backend-nestjs/test/e2e/** | backend-nestjs/test/k6/** | last-verified: 67e8bcc -->

# Testing

## Unit tests

Jest discovers TypeScript specs matching `*.spec.ts` under `backend-nestjs/src`. Run the unit suite from `backend-nestjs/`:

| Purpose                  | Command                                                                  | Last result                     |
| ------------------------ | ------------------------------------------------------------------------ | ------------------------------- |
| Run the unit suite       | `npx jest --forceExit --ci --silent --testPathIgnorePatterns='/test/'`   | Not run (execution was skipped) |
| Run one spec (example)   | `npx jest telemetry/telemetry.service.spec.ts --forceExit --ci --silent` | Not run                         |
| Generate coverage output | `yarn test:cov --runInBand`                                              | Not run                         |

Jest runs in the Node environment and transforms TypeScript with `ts-jest`. Tests commonly construct a Nest `TestingModule` and replace external dependencies with Jest mocks: TypeORM repository tokens, Redis, config, events, and collaborating services. Some shared utilities are module-mocked. For examples, see [user.service.spec.ts](../backend-nestjs/src/users/user.service.spec.ts) and [telemetry.service.spec.ts](../backend-nestjs/src/telemetry/telemetry.service.spec.ts).

Coverage collection is configured, but no coverage threshold is defined in [package.json](../backend-nestjs/package.json); coverage is therefore reported, not enforced as a pass/fail minimum.

List:

```bash
npx jest user.service.spec.ts --forceExit
npx jest device.service.spec.ts --forceExit
npx jest auth.service.spec.ts --forceExit
npx jest attribute.service.spec.ts --forceExit
npx jest attribute-transport.service.spec.ts --forceExit
npx jest telemetry.service.spec.ts --forceExit
npx jest telemetry-batch.service.spec.ts --forceExit
npx jest telemetry-transport.service.spec.ts --forceExit
npx jest device-latest-metric-cache.service.spec.ts --forceExit
npx jest mqtt.service.spec.ts --forceExit
npx jest rpc.service.spec.ts --forceExit
npx jest redis.service.spec.ts --forceExit
npx jest event.service.spec.ts --forceExit
npx jest rule.service.spec.ts --forceExit
npx jest rule.shared.service.spec.ts --forceExit
npx jest dashboard.service.spec.ts --forceExit
npx jest email.service.spec.ts
npx jest common.util.spec.ts
npx jest distributed-lock.util.spec.ts
npx jest mqtt.worker.service.spec.ts --forceExit
npx jest clean-database.cron.spec.ts --forceExit
npx jest telemetry.worker.service.spec.ts --forceExit
npx jest websocket.service.spec.ts --forceExit
npx jest rule-queue.service.spec.ts --forceExit
npx jest rule-queue.shared.service.spec.ts --forceExit
npx jest rule-queue.worker.spec.ts --forceExit
npx jest is-safe-object.decorator.spec.ts
npx jest common.decorator.spec.ts
npx jest is-future.decorator.spec.ts
npx jest is-timezone.decorator.spec.ts
npx jest attribute.dto.spec.ts
npx jest dashboard.dto.spec.ts
npx jest device.dto.spec.ts
npx jest event.dto.spec.ts
npx jest rpc.dto.spec.ts
npx jest rule.dto.spec.ts
npx jest telemetry.dto.spec.ts
npx jest user.dto.spec.ts
```

## Load and stress tests (k6)

Run from `backend-nestjs/`. These tests require k6, a running API, and valid seeded credentials/device IDs. The source defaults `BASE_URL` to `http://api.localhost/api/v1`; set `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `DEVICE_IDS` for the target environment as needed. Do not use production credentials or run stress profiles against production without an approved plan.

| Scenario / metric                                                        | Command                                                                                              | Threshold / expected signal                                                                                                | Last result                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Smoke: API availability, 1 VU for 10s                                    | `k6 run test/k6/scripts/smoke.js`                                                                    | p95 < 500 ms; failed-request rate < 1%                                                                                     | Not run for this documentation pass |
| Telemetry and attribute writes                                           | `k6 run test/k6/scripts/rest-telemetry-write.js` or `k6 run test/k6/scripts/rest-attribute-write.js` | p95 < 800 ms, p99 < 1,500 ms; failed-request rate < 2%                                                                     | Not run for this documentation pass |
| Mixed IoT workload                                                       | `k6 run test/k6/scripts/mixed-iot.js`                                                                | Overall p95 < 1,000 ms and failed-request rate < 2%; scenario p95: telemetry < 800 ms, attributes < 500 ms, reads < 300 ms | Not run for this documentation pass |
| Fixed arrival rate (default 500 requests/s for 1m; override with `RATE`) | `k6 run test/k6/scripts/fixed-rate.js`                                                               | Failed-request rate < 1%; no latency threshold is configured                                                               | Not run for this documentation pass |
| Breaking-point exploration                                               | `k6 run test/k6/scripts/stress-breaking-point.js`                                                    | Exploratory only: no meaningful performance pass/fail threshold; records request failures while ramping                    | Not run for this documentation pass |

Thresholds above are taken from the k6 script configuration. The breaking-point script checks successful responses and flags 429/5xx responses, but its configured `http_req_failed` threshold is `rate<1` (less than 100%), so treat it as an observation run rather than a strict acceptance gate. See the [k6 test guide](../backend-nestjs/test/k6/README.md) for script details and result export. The scripts can write JSON output under `test/k6/results/` for later analysis.

## E2E status

E2E coverage is in progress.

### Required test environment setup

The user **must create both `.env.test` files before starting or running E2E tests**. Copy the existing example files from the repository root:

```bash
cp .env.example .env.test
cp backend-nestjs/.env.example backend-nestjs/.env.test
```

Do not commit either `.env.test` file. These files contain local test credentials and are ignored by Git. Review and adjust the copied values before running Docker Compose, especially `DB_*`, `REDIS_*`, `SUPERADMIN_*`, JWT secrets, and Mosquitto credentials.

- Root `.env.test` supplies Docker Compose service ports and infrastructure credentials.
- `backend-nestjs/.env.test` supplies NestJS and worker runtime configuration.
- Both files are required by `docker-compose.test.yml` and host-side Jest helpers.

E2E tests must not be started until both files exist.

Start the test dependencies and run the suite from `backend-nestjs/`:

```bash
yarn docker:test:up
yarn test:e2e
```

Run one module with a Jest path pattern:

```bash
yarn test:e2e users
yarn test:e2e devices
yarn test:e2e telemetry
yarn test:e2e auth
yarn test:e2e health
```

Stop the test dependencies with `yarn docker:test:down`. E2E specs use the real PostgreSQL, Redis, and API dependencies; reset database state through the existing E2E helpers and never mock application services for these tests.

| Module/spec area | Status      | Current scope                                                              |
| ---------------- | ----------- | -------------------------------------------------------------------------- |
| Health           | Implemented | Health endpoint checks.                                                    |
| Auth             | Implemented | Authentication flows and Redis/DB-backed behavior.                         |
| Users            | In progress | User HTTP APIs and seeded/admin scenarios.                                 |
| Devices          | In progress | Device CRUD, ownership, and attribute HTTP behavior.                       |
| Telemetry        | In progress | Telemetry writes and reads against real PostgreSQL/Redis/API dependencies. |
| Events           | Not started | Persisted event behavior and optional WebSocket delivery.                  |
| MQTT             | Not started | Broker publishing and worker handling.                                     |
| Rules            | Not started | Rule triggering and observable worker side effects.                        |
| RPC              | Not started | Device reply flows through MQTT.                                           |
| Queue            | Not started | BullMQ job assertions through Redis.                                       |
| Rate limit       | Not started | Exhaustion of a limited route, HTTP 429, and Redis counter reset.          |

## Open Questions

- TODO: Reconcile the credentials and expected performance figures in the k6 README with the current script defaults and thresholds before treating README expectations as acceptance criteria.
- TODO: Record final pass/fail results and CI coverage after the remaining E2E modules are implemented.
