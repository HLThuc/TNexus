# k6 Stress Test — IoT Backend

Load and stress testing suite for the TNexus IoT backend, built with [k6](https://k6.io/).

## Structure

```
test/k6/
├── libs/
│   ├── auth.js          # login + auth headers helper
│   └── config.js        # BASE_URL, credentials, thresholds
├── scripts/
│   ├── smoke.js                  # sanity check (1 VU, 10s)
│   ├── rest-telemetry-write.js   # telemetry write (main bottleneck)
│   ├── rest-attribute-write.js   # attribute write
│   ├── mixed-iot.js              # realistic workload (80/15/5)
│   ├── stress-breaking-point.js  # ramp 100 → 5,000 RPS
│   ├── fixed-rate.js             # constant RPS test
│   └── mqtt-telemetry.js         # MQTT path (requires xk6-mqtt)
├── results/             # JSON output (gitignored)
└── README.md
```

## Prerequisites

1. **k6** installed:
   - Ubuntu/Debian: see [k6 install guide](https://k6.io/docs/get-started/installation/)
2. **API running** at `http://localhost:3000` (e.g. `yarn start:dev` or `yarn start:prod`).
3. **Test data seeded**:
   - 1 admin user (default: `admin@test.com` / `Admin@12345`)
   - At least 10 devices (IDs `1`–`10`, or custom via `DEVICE_IDS` env)

## Quick Start

```bash
# From backend-nestjs/ directory

# 1. Start the API
docker compose up -d

# 2. Run smoke test (sanity check, 1 VU, 10s)
k6 run test/k6/scripts/smoke.js

# 3. Run telemetry write test (200 VUs, ~1,400 RPS)
k6 run test/k6/scripts/rest-telemetry-write.js

# 4. Find breaking point (ramp 100 → 5,000 RPS)
k6 run test/k6/scripts/stress-breaking-point.js
```

## Environment Variables

| Variable         | Default                        | Description                                   |
| ---------------- | ------------------------------ | --------------------------------------------- |
| `BASE_URL`       | `http://localhost:3000/api/v1` | API base URL                                  |
| `ADMIN_EMAIL`    | `admin@test.com`               | Admin login email                             |
| `ADMIN_PASSWORD` | `Admin@12345`                  | Admin password                                |
| `DEVICE_IDS`     | `1,2,3,4,5,6,7,8,9,10`         | Comma-separated device IDs                    |
| `RATE`           | `500`                          | Target RPS for `fixed-rate.js`                |
| `MQTT_BROKER`    | `localhost:1883`               | MQTT broker address (for `mqtt-telemetry.js`) |
| `DEVICE_TOKEN`   | (empty)                        | Device UUID for MQTT auth                     |

Example:

```bash
BASE_URL=https://api.example.com/api/v1 \
  ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD=Secret123 \
  DEVICE_IDS=1,2,3,4,5 \
  k6 run test/k6/scripts/rest-telemetry-write.js
```

## Scripts

### `smoke.js` — Sanity check

1 VU, 10s. Verifies API is alive: `GET /users/me` + `GET /devices`.

```bash
k6 run test/k6/scripts/smoke.js
```

### `rest-telemetry-write.js` — Telemetry write (main bottleneck)

Ramping VUs: 0 → 50 → 100 → 200 → 0 over 2m30s. Each iteration sends 5 metrics to a random device (rotated by VU index).

```bash
k6 run test/k6/scripts/rest-telemetry-write.js
```

**Expected**: ~1,400 RPS sustained, p95 < 150ms, 0% error.

### `rest-attribute-write.js` — Attribute write

Constant 50 VUs, 1m. Sends shared attributes to a random device.

```bash
k6 run test/k6/scripts/rest-attribute-write.js
```

### `mixed-iot.js` — Realistic workload

Three scenarios running in parallel:

- **80% VUs**: telemetry writes (`POST /telemetry`)
- **15% VUs**: attribute writes (`POST /attributes/SHARED`)
- **5% VUs**: dashboard reads (`GET /telemetry/latest`)

```bash
k6 run test/k6/scripts/mixed-iot.js
```

**Expected**: ~400 writes/s + ~75 attr/s + ~25 reads/s, p95 < 500ms.

### `stress-breaking-point.js` — Find breaking point

Rate-based ramp: **100 → 5,000 RPS** over 5m30s, with a 1m hold at 5,000 RPS.

```bash
k6 run test/k6/scripts/stress-breaking-point.js
```

**Expected**:

- Sustained: ~1,000–1,200 RPS (p95 117ms, 0% error)
- Degradation: > 1,200 RPS — latency spikes (p95 1.2s), k6 drops requests
- Breaking point: ~2,500–3,000 RPS — backend restart (healthcheck timeout)
- **No 429** (no rate limit) and **no 500** (no server crash) at breaking point

### `fixed-rate.js` — Constant RPS test

Constant arrival rate for a fixed duration. Useful to verify a specific target RPS.

```bash
RATE=1500 k6 run test/k6/scripts/fixed-rate.js
RATE=2000 k6 run test/k6/scripts/fixed-rate.js
```

Threshold: fail if error rate > 1%.

### `mqtt-telemetry.js` — MQTT telemetry (realistic IoT path)

Publishes telemetry via MQTT instead of HTTP. Requires a custom k6 build with the MQTT extension:

```bash
# Build k6 with MQTT extension
go install go.k6.io/xk6/cmd/xk6@latest
xk6 build --with github.com/pmalhaire/xk6-mqtt@latest

# Run with device token (UUID)
DEVICE_TOKEN=<device-uuid> ./k6 run test/k6/scripts/mqtt-telemetry.js
```

## Output & Analysis

### Console

k6 prints real-time metrics (RPS, p95, error rate) and a summary at the end.

### JSON (for custom analysis)

```bash
k6 run --out json=test/k6/results/breaking-$(date +%s).json test/k6/scripts/stress-breaking-point.js
```

### Key Metrics

| Metric               | Meaning                                |
| -------------------- | -------------------------------------- |
| `http_reqs`          | Total requests + RPS                   |
| `http_req_duration`  | Latency (p50, p90, p95, p99, p99.9)    |
| `http_req_failed`    | Error rate (timeout, 429, 500)         |
| `dropped_iterations` | Requests k6 couldn't send (VU blocked) |
| `vus`                | Active virtual users                   |

### Distinguish failure modes

| Signal                     | Meaning                                       |
| -------------------------- | --------------------------------------------- |
| `http_req_failed` with 429 | Rate limit (counter threshold)                |
| `http_req_failed` with 500 | Server error (DB/Redis crash)                 |
| `connection reset by peer` | Backend restart (healthcheck/OOM)             |
| `request timeout`          | Server saturated (event loop block)           |
| `dropped_iterations` high  | k6 can't create VUs fast enough (server slow) |

## Infrastructure Notes

### Running against Docker

If backend runs in Docker (recommended for accurate results):

```bash
# From repo root
docker compose up -d backend

# Run test
k6 run backend-nestjs/test/k6/scripts/rest-telemetry-write.js
```
