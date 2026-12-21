<!-- source: backend-nestjs/package.json | backend-nestjs/src/**/*.spec.ts | backend-nestjs/test/e2e/** | backend-nestjs/test/k6/** | last-verified: 2026-12-19 -->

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
npx jest dashboard.service.spec.ts --forceExit
npx jest email.service.spec.ts
npx jest common.util.spec.ts
npx jest distributed-lock.util.spec.ts
npx jest mqtt.worker.service.spec.ts --forceExit
npx jest clean-database.cron.spec.ts --forceExit
npx jest telemetry.worker.service.spec.ts --forceExit
npx jest websocket.service.spec.ts --forceExit
npx jest rule-queue.service.spec.ts --forceExit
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

Run load tests from `backend-nestjs/`. The suite requires k6, both test environment files, the test Docker stack, and the dedicated test database. Create the root `.env.test` and `backend-nestjs/.env.test`, then start the worker and backend:

```bash
cd backend-nestjs
yarn docker:test up -d --build worker backend
```

The supported runner resets and seeds only the configured test database. It creates a normal load-test user and the requested number of owned devices, then passes `K6_USER_EMAIL`, `K6_USER_PASSWORD`, and `DEVICE_IDS` to k6:

```bash
node test/k6/scripts/run-k6-test.cjs smoke.js 1
node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000
node test/k6/scripts/run-k6-test.cjs rest-telemetry-write.js 2000
node test/k6/scripts/run-k6-test.cjs rest-attribute-write.js 2000
node test/k6/scripts/run-k6-test.cjs mixed-iot.js 2000
```

The device count defaults to `2000` when omitted. Never run the reset/seeding runner against production.

| Scenario                  | Default profile                                                     | Thresholds                                                 | Recorded result                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Smoke                     | 1 VU, 10 seconds                                                    | HTTP failures < 1%; p95 < 500 ms                           | Use for API, credential, and device-access sanity checks. No dedicated smoke benchmark report is currently recorded.                                                                                                                                                                                                                                                                                                                                                           |
| Sustained telemetry write | 5,000 RPS, 10 minutes, 1 metric/request                             | HTTP failures < 1%; checks > 99%; dropped iterations < 100 | 5k RPS runs completed 0% HTTP failures and 100% checks, but split Redis still dropped 4,660 iterations and single Redis dropped 6,651. The 7-backend 4.5k RPS local-cache rerun had 0% failures and 100% checks with 33.46 ms average/p95 70.23 ms, but still dropped 9,546 iterations. A production-mode 1,333 RPS split-Redis run passed with 0 dropped iterations and 36.80 ms p95. See [REST telemetry report](../backend-nestjs/test/k6/results/rest-telemetry-write.md). |
| Sustained attribute write | 5,000 RPS, 5 minutes, 3 shared attributes/request                   | HTTP failures < 1%; checks > 99%; dropped iterations < 100 | All completed configurations failed. One backend/pool 15 measured 92.91% failures; seven backends/pool 10 measured 46.73%; seven backends/pool 15 measured 70.33%. Severe dropped-iteration pressure ranged from 890,626 to 1,082,624. See [REST attribute report](../backend-nestjs/test/k6/results/rest-attribute-write.md).                                                                                                                                                 |
| Mixed IoT workload        | 2,500 RPS, 10 minutes, 90% telemetry/10% attributes                 | HTTP failures < 1%; checks > 99%; dropped iterations < 100 | The 2,500 RPS 90/10 run passed: 0% failures, 100% checks, 1 dropped iteration, 13.40 ms average, and 21.31 ms p95. The 3,000 RPS 90/10 run had 0% failures and 100% checks but dropped 333 iterations. The 3,000 RPS 80/20 run had 16.33% failures and 3,801 dropped iterations. See [mixed IoT report](../backend-nestjs/test/k6/results/mixed-iot.md).                                                                                                                       |
| Breaking-point ramp       | Staged RPS exploration, 1 telemetry record or 5 records per request | 1% HTTP-failure boundary; report output is exploratory     | Five backends with 1 record remained error-free through 5k RPS and crossed the 1% threshold at 6k RPS. Two backends with 1 record crossed at 3k RPS. Two backends with 5 records crossed at 1.8k RPS, with 6.20% failures and no dropped iterations. See [breaking-point report](../backend-nestjs/test/k6/results/stress-breaking-point.md).                                                                                                                                  |

The sustained-write thresholds are implemented directly in the k6 scripts. Key environment variables are `BASE_URL`, `K6_USER_EMAIL`, `K6_USER_PASSWORD`, `DEVICE_IDS`, `TARGET_RATE`, `DURATION`, `METRIC_COUNT`, `TELEMETRY_PERCENT`, `ATTRIBUTE_METRIC_COUNT`, and `RATE_LIMIT_MODE`. `DEVICE_IDS` is normally populated by `run-k6-test.cjs`; for manual execution, set it along with the normal load-test credentials.

For manual k6 execution:

```bash
K6_USER_EMAIL=k6-user@example.com \
K6_USER_PASSWORD='Choose-A-Test-Password' \
DEVICE_IDS='id1,id2,...' \
k6 run test/k6/scripts/rest-telemetry-write.js
```

The benchmark reports are stored under `backend-nestjs/test/k6/results/`. MQTT telemetry is not included in the completed benchmark set; `mqtt-telemetry.js` remains available for separate development.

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
yarn test:e2e attributes
yarn test:e2e auth
yarn test:e2e dashboards
yarn test:e2e devices
yarn test:e2e events
yarn test:e2e health
yarn test:e2e mqtt
yarn test:e2e rpc
yarn test:e2e rules
yarn test:e2e telemetry
yarn test:e2e users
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

- TODO: Record final pass/fail results and CI coverage after the remaining E2E modules are implemented.
