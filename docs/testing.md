<!-- source: backend-nestjs/package.json | backend-nestjs/src/**/*.spec.ts | backend-nestjs/test/k6/** | last-verified: unverified -->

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
npx jest flush-telemetry.cron.spec.ts --forceExit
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

E2E tests are intentionally out of scope for this testing pass; no E2E command is included or reported as run. The repository has an E2E Jest configuration, but this guide covers unit tests and optional k6 load/stress testing only.

## Open Questions

- TODO: Reconcile the credentials and expected performance figures in the k6 README with the current script defaults and thresholds before treating README expectations as acceptance criteria.
