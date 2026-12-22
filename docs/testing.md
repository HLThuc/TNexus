<!-- source: backend-nestjs/package.json | backend-nestjs/src/**/*.spec.ts | backend-nestjs/test/e2e/** | backend-nestjs/test/k6/** | last-verified: 2026-12-19 -->

# Testing

## Unit tests

Jest discovers TypeScript specs matching `*.spec.ts` under `backend-nestjs/src`. Run the unit suite from `backend-nestjs/`:

| Purpose                  | Command                                                      | Last result                     |
| ------------------------ | ------------------------------------------------------------ | ------------------------------- |
| Run the unit suite       | `npx jest --ci --silent --testPathIgnorePatterns='/test/'`   | Not run (execution was skipped) |
| Run one spec (example)   | `npx jest telemetry/telemetry.service.spec.ts --ci --silent` | Not run                         |
| Generate coverage output | `yarn test:cov --runInBand`                                  | Not run                         |

Jest runs in the Node environment and transforms TypeScript with `ts-jest`. Tests commonly construct a Nest `TestingModule` and replace external dependencies with Jest mocks: TypeORM repository tokens, Redis, config, events, and collaborating services. Some shared utilities are module-mocked. For examples, see [user.service.spec.ts](../backend-nestjs/src/users/user.service.spec.ts) and [telemetry.service.spec.ts](../backend-nestjs/src/telemetry/telemetry.service.spec.ts).

Coverage collection is configured, but no coverage threshold is defined in [package.json](../backend-nestjs/package.json); coverage is therefore reported, not enforced as a pass/fail minimum.

List:

```bash
npx jest user.dto.spec.ts
npx jest user.service.spec.ts
npx jest app.controller.spec.ts
npx jest redis.service.spec.ts
npx jest websocket.service.spec.ts
npx jest email.service.spec.ts
npx jest rule-queue.worker.spec.ts
npx jest telemetry.worker.service.spec.ts
npx jest mqtt.worker.service.spec.ts
npx jest clean-database.cron.spec.ts
npx jest rule.dto.spec.ts
npx jest rule.service.spec.ts
npx jest rule-queue.service.spec.ts
npx jest attribute.dto.spec.ts
npx jest attribute.service.spec.ts
npx jest attribute-transport.service.spec.ts
npx jest telemetry-batch.service.spec.ts
npx jest telemetry-transport.service.spec.ts
npx jest device-latest-metric-cache.service.spec.ts
npx jest telemetry.dto.spec.ts
npx jest telemetry.service.spec.ts
npx jest mqtt.service.spec.ts
npx jest is-timezone.decorator.spec.ts
npx jest is-future.decorator.spec.ts
npx jest is-safe-object.decorator.spec.ts
npx jest common.decorator.spec.ts
npx jest distributed-lock.util.spec.ts
npx jest common.util.spec.ts
npx jest event.service.spec.ts
npx jest event.dto.spec.ts
npx jest rpc.dto.spec.ts
npx jest rpc.service.spec.ts
npx jest dashboard.dto.spec.ts
npx jest dashboard.service.spec.ts
npx jest device.dto.spec.ts
npx jest device.service.spec.ts
npx jest auth.service.spec.ts
```

## Load and stress tests (k6)

Run load tests from `backend-nestjs/`. The suite requires k6, both test environment files, the test Docker stack, and the dedicated test database. Create the root `.env.test` and `backend-nestjs/.env.test`, then start the worker and backend:

```bash
cd backend-nestjs
yarn docker:test up -d --build worker backend
```

The supported runner resets and seeds only the configured test database. It creates a normal load-test user and the requested number of owned devices, then passes `K6_USER_EMAIL`, `K6_USER_PASSWORD`, `DEVICE_IDS`, and `DEVICE_TOKENS` to k6. The device tokens support the persistent MQTT connection test.

```bash
node test/k6/scripts/run-k6-test.cjs smoke.js 1
node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000
node test/k6/scripts/run-k6-test.cjs rest-telemetry-write.js 2000
node test/k6/scripts/run-k6-test.cjs rest-attribute-write.js 2000
node test/k6/scripts/run-k6-test.cjs mixed-iot.js 2000
node test/k6/scripts/run-k6-test.cjs mqtt-telemetry.js 2000
```

The device count defaults to `2000` when omitted. Never run the reset/seeding runner against production. The runner prepares MQTT `DEVICE_TOKENS`; the script defaults `DEVICE_COUNT` to the number of supplied tokens, so the command above opens 2,000 connections and uses the script defaults of 3,000 messages/second for 10 minutes. The runner requires the test API to be available because it resets and seeds the test database, including rotating the seeded admin password through the API.

| Scenario                  | Default profile                                                     | Thresholds                                                                  | Recorded result                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Smoke                     | 1 VU, 10 seconds                                                    | HTTP failures < 1%; p95 < 500 ms                                            | Use for API, credential, and device-access sanity checks. No dedicated smoke benchmark report is currently recorded.                                                                                                                                                                                                                                                                                                                                                           |
| Sustained telemetry write | 5,000 RPS, 10 minutes, 1 metric/request                             | HTTP failures < 1%; checks > 99%; dropped iterations < 100                  | 5k RPS runs completed 0% HTTP failures and 100% checks, but split Redis still dropped 4,660 iterations and single Redis dropped 6,651. The 7-backend 4.5k RPS local-cache rerun had 0% failures and 100% checks with 33.46 ms average/p95 70.23 ms, but still dropped 9,546 iterations. A production-mode 1,333 RPS split-Redis run passed with 0 dropped iterations and 36.80 ms p95. See [REST telemetry report](../backend-nestjs/test/k6/results/rest-telemetry-write.md). |
| Sustained attribute write | 700 RPS, 5 or 10 minutes, 3 shared attributes/request               | HTTP failures < 1%; checks > 99%                                            | Both completed runs passed with 0% HTTP failures and 100% checks. The 5-minute run dropped 93 iterations (p95 17.07 ms); the 10-minute run dropped 143 (p95 14.10 ms). The dropped-iteration threshold is commented out in the script, so the 10-minute run exceeds the former <100 target while passing active thresholds. See [REST attribute report](../backend-nestjs/test/k6/results/rest-attribute-write.md).                                                            |
| Mixed IoT workload        | 2,500 RPS, 10 minutes, 90% telemetry/10% attributes                 | HTTP failures < 1%; checks > 99%; dropped iterations < 100                  | The 2,500 RPS 90/10 run passed: 0% failures, 100% checks, 1 dropped iteration, 13.40 ms average, and 21.31 ms p95. The 3,000 RPS 90/10 run had 0% failures and 100% checks but dropped 333 iterations. The 3,000 RPS 80/20 run had 16.33% failures and 3,801 dropped iterations. See [mixed IoT report](../backend-nestjs/test/k6/results/mixed-iot.md).                                                                                                                       |
| Breaking-point ramp       | Staged RPS exploration, 1 telemetry record or 5 records per request | 1% HTTP-failure boundary; report output is exploratory                      | Five backends with 1 record remained below 1% failures through 5.5k RPS and crossed at 6k RPS. Two backends with 1 record crossed at 3k RPS. Two backends with 5 records crossed at 1.8k RPS, with 6.20% failures and no dropped iterations. See [breaking-point report](../backend-nestjs/test/k6/results/stress-breaking-point.md). |
| Breaking-point attributes | Staged RPS exploration, 3 attribute records per request             | 1% HTTP-failure boundary; report output is exploratory                      | All three configurations crossed at the 1,500 RPS stage: one backend/256 MiB had 47.62% failures and 30,351 dropped iterations; one backend/512 MiB had 36.65% failures and 55,590 dropped iterations; five backends had 25.99% failures and 78,238 dropped iterations. See [breaking-point report](../backend-nestjs/test/k6/results/stress-breaking-point.md). |
| MQTT telemetry            | 3,000 messages/s, 10 minutes, 2,000 persistent connections          | Publish success > 99%; failures < 1; dropped iterations < 100; p95 < 100 ms | Both runs had 0 publish failures and dropped iterations, with about 2,720 messages/s actual throughput and 2–3 ms p95 PUBACK latency. Run 2 persisted 10,024 fewer telemetry records than published; cause is unverified. See [MQTT telemetry report](../backend-nestjs/test/k6/results/mqtt-telemetry.md).                                                                                                                                                                    |

Thresholds are defined by each k6 script; note that the dropped-iteration threshold is currently disabled in `rest-attribute-write.js`. Key environment variables include `BASE_URL`, `K6_USER_EMAIL`, `K6_USER_PASSWORD`, `DEVICE_IDS`, `DEVICE_TOKENS`, `TARGET_RATE`, `DURATION`, `METRIC_COUNT`, `TELEMETRY_PERCENT`, `ATTRIBUTE_METRIC_COUNT`, `RATE_LIMIT_MODE`, `WRITE_TYPE`, `LOAD_PROFILE`, and `SCOPE`. `run-k6-test.cjs` prepares `DEVICE_IDS` and `DEVICE_TOKENS` for the HTTP scripts. MQTT requires per-device tokens and is run directly with k6 after preparing token data.

For manual k6 execution:

```bash
K6_USER_EMAIL=k6-user@example.com \
K6_USER_PASSWORD='Choose-A-Test-Password' \
DEVICE_IDS='id1,id2,...' \
k6 run test/k6/scripts/rest-telemetry-write.js
```

The benchmark reports are stored under `backend-nestjs/test/k6/results/`. MQTT telemetry is included in the completed benchmark set; see [MQTT telemetry report](../backend-nestjs/test/k6/results/mqtt-telemetry.md).

## E2E status

E2E specs cover the implemented scenarios listed below. They are not yet included in CI/CD; the GitHub Actions workflow currently runs unit tests before building and deploying.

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

| Module/spec area | Status      | Current scope                                                                                               |
| ---------------- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| Attributes       | Implemented | REST attribute CRUD, filtering, and ownership checks.                                                       |
| Auth             | Implemented | Authentication flows and Redis/DB-backed behavior.                                                          |
| Dashboards       | Implemented | Dashboard CRUD, limits, ownership, and default-dashboard behavior.                                          |
| Devices          | Implemented | Device CRUD, ownership, limits, and validation.                                                             |
| Events           | Implemented | Event listing, read-state filtering, and read-pointer updates.                                              |
| Health           | Implemented | Health endpoint checks.                                                                                     |
| MQTT             | Implemented | MQTT attribute subscriptions and attribute retrieval requests.                                              |
| Queue            | Partial     | Rule queue scheduler/job assertions are covered in the Rules E2E spec; no separate Queue E2E spec exists.  |
| Rate limit       | Not covered | No dedicated E2E spec currently tests HTTP 429 exhaustion and counter reset.                                 |
| Rules            | Implemented | Rule CRUD, scheduling, actions, ownership, and threshold-triggered events.                                  |
| RPC              | Implemented | One-way and two-way RPC requests over MQTT.                                                                 |
| Telemetry        | Implemented | Telemetry writes, reads, deletion, and persistence through the worker.                                      |
| Users            | Implemented | User HTTP APIs, hierarchy, password changes, and admin scenarios.                                           |
| WebSocket        | Implemented | Authentication, subscriptions, event/attribute/telemetry delivery, and unsubscribe behavior.               |

## Open Questions

- TODO: Add the E2E suite to CI/CD and record its CI pass/fail results.
