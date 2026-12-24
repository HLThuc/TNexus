# k6 Stress Test — IoT Backend

Load and stress testing suite for the TNexus IoT backend, built with [k6](https://k6.io/).

## Structure

```
test/k6/
├── libs/
│   ├── auth.js          # login + auth headers helper
│   ├── config.js        # BASE_URL, credentials, thresholds
│   ├── test-db.cjs      # Node helpers for test DB connection, ensureDatabase(), migrations
│   └── k6-data.cjs      # resetDb() and prepareK6Data() Node helper functions
├── scripts/
│   ├── smoke.js                  # sanity check (1 VU, 10s)
│   ├── rest-telemetry-write.js   # telemetry write (main bottleneck)
│   ├── rest-attribute-write.js   # attribute write
│   ├── mixed-iot.js              # realistic workload (telemetry/attributes)
│   ├── stress-breaking-point.js  # staged RPS ramp to the failure boundary
│   └── run-k6-test.cjs           # prepare test data and run a completed script
├── results/
│   ├── rest-telemetry-write.md
│   ├── rest-attribute-write.md
│   ├── mqtt-telemetry.md
│   ├── mixed-iot.md
│   └── stress-breaking-point.md
└── README.md

The MQTT sustained-load result is documented in [mqtt-telemetry.md](./results/mqtt-telemetry.md).
```

## Prerequisites

1. **k6** installed.
2. Create both test environment files:
   - Repository root: `.env.test`
   - Backend package: `backend-nestjs/.env.test`
3. The test stack requires both files because:
   - `.env.test` is used as the Docker Compose environment and root-level database configuration.
   - `backend-nestjs/.env.test` is passed into the backend and worker containers by `docker-compose.test.yml`.
4. Start the test API and worker from `backend-nestjs/`:

```bash
cd backend-nestjs
yarn docker:test up -d --build worker backend
```

5. **Test data prepared** automatically by `run-k6-test.cjs`, or manually with `prepareK6Data()`.

The runner loads `../../../../.env.test` from `test/k6/scripts/`, so database and k6 settings must be available in the repository root `.env.test`.

## Quick Start

Run the following commands from `backend-nestjs/`. The supported runner resets and seeds the dedicated test database, creates a normal load user and devices, and passes the generated device IDs to k6:

```bash
# Smoke test (1 VU, 1 device)
node test/k6/scripts/run-k6-test.cjs smoke.js 1

# Stress-breaking-point test (default 2,000 devices)
node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000

# REST telemetry sustained-load test
RUN_MODE='warmup' node test/k6/scripts/run-k6-test.cjs rest-telemetry-write.js 2000 && \
  RUN_MODE='main' PREPARE='false' node test/k6/scripts/run-k6-test.cjs rest-telemetry-write.js 2000

# REST attribute sustained-load test
node test/k6/scripts/run-k6-test.cjs rest-attribute-write.js 2000

# Mixed IoT workload
node test/k6/scripts/run-k6-test.cjs mixed-iot.js 2000
```

The second argument is the number of test devices. It defaults to `2000` when omitted:

```bash
node test/k6/scripts/run-k6-test.cjs smoke.js
```

The runner destroys and recreates test data only in the configured test database. Never run it against production.

For a manually prepared account, set `K6_USER_EMAIL`, `K6_USER_PASSWORD`, and `DEVICE_IDS`, then invoke k6 directly:

```bash
K6_USER_EMAIL=k6-user@example.com \
K6_USER_PASSWORD='Choose-A-Test-Password' \
DEVICE_IDS='id1,id2,...' \
k6 run test/k6/scripts/rest-telemetry-write.js
```

Using `run-k6-test.cjs` is recommended because it prepares the normal load user, owned devices, and environment variables automatically.

## Environment Variables

| Variable                 | Default                       | Description                                                                      |
| ------------------------ | ----------------------------- | -------------------------------------------------------------------------------- |
| `BASE_URL`               | `http://api.localhost/api/v1` | API base URL                                                                     |
| `ADMIN_EMAIL`            | `admin@example.com`           | Legacy admin account; used by scripts that intentionally run attributes as admin |
| `K6_USER_EMAIL`          | `k6-user@example.com`         | Normal load-test account                                                         |
| `K6_USER_PASSWORD`       | `password1234`                | Load-test account password                                                       |
| `DEVICE_IDS`             | (required)                    | Comma-separated owned device IDs                                                 |
| `TARGET_RATE`            | script-specific               | Constant target RPS                                                              |
| `DURATION`               | script-specific               | Test duration                                                                    |
| `METRIC_COUNT`           | `1`                           | Telemetry metrics per telemetry request                                          |
| `TELEMETRY_PERCENT`      | `90`                          | Telemetry share in `mixed-iot.js`                                                |
| `ATTRIBUTE_METRIC_COUNT` | `3`                           | Attribute records per mixed workload request                                     |
| `RATE_LIMIT_MODE`        | `disabled`                    | Attribute test mode: `enabled` or `disabled`                                     |

Example:

```bash
TARGET_RATE=4500 DURATION=10m METRIC_COUNT=1 \
DEVICE_IDS='id1,id2,...' \
K6_USER_EMAIL=k6-user@example.com \
K6_USER_PASSWORD='Choose-A-Test-Password' \
k6 run test/k6/scripts/rest-telemetry-write.js
```

## Scripts

### `smoke.js` — Sanity check

Run 1 VU for 10 seconds. Verifies the normal load user and device access.

```bash
node test/k6/scripts/run-k6-test.cjs smoke.js 1
```

### `rest-telemetry-write.js` — Sustained telemetry load

Uses a constant-arrival-rate executor. The default target is 5,000 RPS for 10 minutes, with 1 telemetry record per request. Configure `TARGET_RATE`, `DURATION`, and `METRIC_COUNT` as needed.

```bash
node test/k6/scripts/run-k6-test.cjs rest-telemetry-write.js 2000
```

Observed results:

- Production-style 3-backend, 1,333 RPS run: 0% HTTP failures and 0 dropped iterations; p95 36.80 ms.
- 7-backend, 4.5k RPS run with local cache: 0% HTTP failures, 100% checks, 33.46 ms average latency, and 70.23 ms p95.
- Split Redis was more stable and lower latency than single Redis at 5k RPS, but 4,660 dropped iterations remained.

See [REST telemetry report](./results/rest-telemetry-write.md).

### `mqtt-telemetry.js` — Persistent MQTT telemetry load

Opens one persistent MQTT connection per device and publishes QoS 1 telemetry at a configured global target rate. The completed benchmark used 2,000 devices and a 3,000 messages/second target for 10 minutes per run.

See [MQTT telemetry report](./results/mqtt-telemetry.md).

### `rest-attribute-write.js` — Sustained attribute load

Defaults to 700 RPS for 10 minutes and sends 3 shared attributes per request. The current completed runs tested 700 RPS for 5 and 10 minutes; both had 0% HTTP failures and 100% checks. The 5-minute run recorded 93 dropped iterations and the 10-minute run recorded 143. Dropped iterations are not an active threshold in the script.

```bash
node test/k6/scripts/run-k6-test.cjs rest-attribute-write.js 2000
```

See [REST attribute report](./results/rest-attribute-write.md).

### `mixed-iot.js` — Mixed telemetry and attribute workload

Uses a constant target RPS and splits each iteration by `TELEMETRY_PERCENT`. The default is 90% telemetry and 10% attributes, with 1 telemetry metric and 3 attributes per respective request.

```bash
node test/k6/scripts/run-k6-test.cjs mixed-iot.js 2000
```

Observed results:

- 2,500 RPS, 90/10: passed HTTP, check, and dropped-iteration thresholds; 2,498.14 actual RPS, 21.31 ms p95, 1 dropped iteration.
- 3,000 RPS, 90/10: 0% HTTP failures and 100% checks, but 333 dropped iterations.
- 3,000 RPS, 80/20: 16.33% HTTP failures, 83.66% checks, and 3,801 dropped iterations due to telemetry queue saturation.

See [mixed IoT report](./results/mixed-iot.md).

### `stress-breaking-point.js` — Breaking-point ramp

Runs staged target-RPS buckets and records per-stage actual throughput, failures, status distribution, and dropped iterations.

```bash
node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000
```

The test writes telemetry by default. `WRITE_TYPE` selects `telemetry` or `attributes`, and `LOAD_PROFILE` selects `singleRecord` or `multiRecord`. Profiles are separate for each write type; attribute profiles use lower RPS targets. `SCOPE` selects the attribute scope (defaults to `SHARED`).

```bash
# Telemetry (default write type and profile)
node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000

# Attribute writes with the multi-record load profile
WRITE_TYPE=attributes LOAD_PROFILE=multiRecord SCOPE=SHARED \\
  node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000

# Attribute writes with the single-record load profile
WRITE_TYPE=attributes LOAD_PROFILE=singleRecord SCOPE=SHARED \\
  node test/k6/scripts/run-k6-test.cjs stress-breaking-point.js 2000
```

Observed configurations:

- 5 backends, 1 record/save: error-free through 5k RPS; 6k RPS crossed the threshold with 19.16% failures and 223,717 dropped iterations.
- 2 backends, 1 record/save: crossed the threshold at 3k RPS with 1.01% failures and 499,268 dropped iterations.
- 2 backends, 5 records/save: 1.8k RPS breaking stage with 6.20% failures; 0 dropped iterations but worker CPU reached 85.62%.

See [breaking-point report](./results/stress-breaking-point.md).

`mqtt-telemetry.js` is excluded from the completed result set and is not documented here until its MQTT benchmark is run.
