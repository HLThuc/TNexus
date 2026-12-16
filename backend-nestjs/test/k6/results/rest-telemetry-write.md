# k6 Rest Telemetry Sustained-Load Test Report

## Test Summary

- **Test:** `rest-telemetry-write.js`
- **Workload:** Telemetry writes (`POST /telemetry/devices/{deviceId}`)
- **Payload:** Varies by run; 1 record/request in the 5k RPS runs and 5 records/request in the 1,333 RPS production run
- **Duration:** 10 minutes per sustained-load run
- **Primary comparison:** 1 Redis container vs separate main and telemetry Redis containers
- **Source result:** [`rest-telemetry-write.txt`](./rest-telemetry-write.txt)

The test file uses these k6 thresholds:

- HTTP failure rate: less than 1%
- Check success rate: greater than 99%
- Dropped iterations: fewer than 100

## Run 1 — Development, 5k RPS, One Redis Instance

### Configuration

- Target rate: 5,000 RPS
- Backend instances: 6 containers
- Redis instances: 1 (`tiot-redis-1`)
- Payload: 1 telemetry record per HTTP request
- Run mode: watch/development mode
- Maximum configured VUs: 3,632

### Infrastructure Snapshot

| Container  |     CPU | Memory usage | Memory limit | PIDs |
| ---------- | ------: | -----------: | -----------: | ---: |
| Redis      |  89.49% |    13.46 MiB |    31.26 GiB |   11 |
| Backend 1  | 103.56% |    726.7 MiB |    31.26 GiB |   33 |
| Backend 2  | 108.86% |      942 MiB |    31.26 GiB |   33 |
| Backend 3  | 102.19% |    718.2 MiB |    31.26 GiB |   33 |
| Backend 4  | 100.37% |    940.3 MiB |    31.26 GiB |   33 |
| Backend 5  |  88.51% |    946.4 MiB |    31.26 GiB |   33 |
| Backend 6  | 115.46% |      946 MiB |    31.26 GiB |   33 |
| PostgreSQL |  28.26% |    120.9 MiB |    31.26 GiB |   11 |
| Worker     |  57.38% |    943.1 MiB |    31.26 GiB |   33 |
| Caddy      | 192.86% |    365.8 MiB |    31.26 GiB |   28 |
| Mosquitto  |   0.02% |    3.109 MiB |    31.26 GiB |    1 |
| Autoheal   |   3.30% |      600 KiB |    31.26 GiB |    2 |

### k6 Results

- Total HTTP requests: 2,993,351
- Actual HTTP throughput: 4,986.05 RPS
- Completed iterations: 2,993,350
- Dropped iterations: 6,651
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Active VUs: 773 minimum, 3,474 maximum
- Maximum VUs: 3,632

### HTTP Latency

| Statistic |  Duration |
| --------- | --------: |
| Average   | 192.39 ms |
| Minimum   |   4.49 ms |
| Median    |  71.31 ms |
| p90       | 258.39 ms |
| p95       | 964.81 ms |
| p99       |    2.75 s |
| p99.9     |    3.84 s |
| Maximum   |   26.66 s |

### Threshold Result

- `http_req_failed`: passed
- `checks`: passed
- `dropped_iterations`: failed (`6,651` > `100`)

The run produced no HTTP failures and all telemetry checks passed. However, k6 dropped 6,651 iterations, so the configured 5k RPS target was not sustained completely by the load generator.

## Run 2 — Development, 5k RPS, Separate Telemetry Redis

### Configuration

- Target rate: 5,000 RPS
- Backend instances: 6 containers
- Redis instances: 2 containers
  - `tiot-redis-1` for general Redis workload
  - `tiot-redis-telemetry-1` for telemetry data
- Run mode: watch/development mode
- Payload: 1 telemetry record per HTTP request
- Maximum configured VUs: 3,127

### Infrastructure Snapshot

| Container       |     CPU | Memory usage | Memory limit | PIDs |
| --------------- | ------: | -----------: | -----------: | ---: |
| Caddy           | 188.83% |    410.9 MiB |    31.26 GiB |   30 |
| Autoheal        |   0.00% |      608 KiB |    31.26 GiB |    2 |
| Backend 1       | 113.85% |    886.7 MiB |    31.26 GiB |   33 |
| Backend 2       | 107.73% |    890.4 MiB |    31.26 GiB |   33 |
| Backend 3       | 107.08% |    893.1 MiB |    31.26 GiB |   33 |
| Backend 4       | 107.50% |    891.9 MiB |    31.26 GiB |   33 |
| Backend 5       | 107.63% |    878.6 MiB |    31.26 GiB |   33 |
| Backend 6       | 106.54% |    897.3 MiB |    31.26 GiB |   33 |
| Worker          |  58.53% |    900.8 MiB |    31.26 GiB |   33 |
| Frontend        |   0.01% |    419.5 MiB |    31.26 GiB |   50 |
| Redis           |  77.41% |    11.43 MiB |    31.26 GiB |    9 |
| Redis telemetry |  25.12% |    8.504 MiB |    31.26 GiB |    9 |
| PostgreSQL      |  31.21% |    191.4 MiB |    31.26 GiB |   11 |
| Mosquitto       |   0.02% |    3.109 MiB |    31.26 GiB |    1 |

### k6 Results

- Total HTTP requests: 2,995,337
- Actual HTTP throughput: 4,973.49 RPS
- Completed iterations: 2,995,336
- Dropped iterations: 4,660
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Active VUs: 5 minimum, 3,082 maximum
- Maximum VUs: 3,127

### HTTP Latency

| Statistic |  Duration |
| --------- | --------: |
| Average   | 151.75 ms |
| Minimum   |   4.39 ms |
| Median    |  68.92 ms |
| p90       | 222.36 ms |
| p95       | 675.33 ms |
| p99       |    1.99 s |
| p99.9     |    3.22 s |
| Maximum   |    6.41 s |

### Threshold Result

- `http_req_failed`: passed
- `checks`: passed
- `dropped_iterations`: failed (`4,660` > `100`)

The split-Redis run had fewer dropped iterations and materially lower latency than the single-Redis development run. It still failed the strict dropped-iteration threshold.

## Run 3 — Production Mode, 1,333 RPS, Separate Telemetry Redis

### Configuration

- Target rate: 1,333 RPS
- Backend instances: 3 containers
- Redis instances: 2 containers
  - `tiot-redis-1` for general Redis workload
  - `tiot-redis-telemetry-1` for telemetry data
- Run mode: production, without watch mode
- Maximum configured VUs: 1,000
- Payload: 5 telemetry records per HTTP request (5 rc/rq)

### Infrastructure Snapshot

| Container       |     CPU | Memory usage | Memory limit | PIDs |
| --------------- | ------: | -----------: | -----------: | ---: |
| Redis telemetry |  15.96% |    8.418 MiB |      256 MiB |    9 |
| PostgreSQL      |  42.34% |    162.6 MiB |      384 MiB |   11 |
| Caddy           |  51.65% |    153.2 MiB |    31.26 GiB |   24 |
| Redis           |  53.16% |    10.83 MiB |      256 MiB |    6 |
| Mosquitto       |   0.02% |    4.219 MiB |      128 MiB |    1 |
| Autoheal        |   0.00% |      608 KiB |       32 MiB |    2 |
| Backend 1       |  98.86% |    113.3 MiB |      256 MiB |   11 |
| Backend 2       | 103.74% |    107.4 MiB |      256 MiB |   11 |
| Backend 3       |  93.05% |    114.9 MiB |      256 MiB |   11 |
| Worker          |  85.60% |      100 MiB |      256 MiB |   11 |

### k6 Results

- Total HTTP requests: 799,803
- Actual HTTP throughput: 1,332.84 RPS
- Completed iterations: 799,802
- Dropped iterations: 0
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Active VUs: 6 minimum, 69 maximum
- Maximum VUs: 1,000
- Test duration: 10m00.1s
- Interrupted iterations: 0

### HTTP Latency

| Statistic |  Duration |
| --------- | --------: |
| Average   |  12.57 ms |
| Minimum   |   3.09 ms |
| Median    |   8.73 ms |
| p90       |  25.01 ms |
| p95       |  36.80 ms |
| p99       |  52.48 ms |
| p99.9     | 114.76 ms |
| Maximum   | 284.71 ms |

The production run had no dropped iterations and 0% HTTP failures. It therefore demonstrates a stable sustained-load result at 1,333 RPS.

In the production run, 1,332.84 HTTP requests/s carrying 5 records each represents approximately 6,664 telemetry records/s submitted to the system.

## Comparison

| Run                      | Redis topology            | Backend instances | Payload | Target RPS | Actual RPS | HTTP failures | Dropped iterations | Avg latency | p95 latency |
| ------------------------ | ------------------------- | ----------------: | ------- | ---------: | ---------: | ------------: | -----------------: | ----------: | ----------: |
| Development, one Redis   | 1 Redis                   |                 6 | 1 rc/rq |      5,000 |   4,986.05 |         0.00% |              6,651 |   192.39 ms |   964.81 ms |
| Development, split Redis | General + telemetry Redis |                 6 | 1 rc/rq |      5,000 |   4,973.49 |         0.00% |              4,660 |   151.75 ms |   675.33 ms |
| Production, split Redis  | General + telemetry Redis |                 3 | 5 rc/rq |      1,333 |   1,332.84 |         0.00% |                  0 |    12.57 ms |    36.80 ms |

## Redis Split Analysis

The split-Redis 5k RPS development run compared with the equivalent 5k RPS single-Redis run showed:

- Dropped iterations reduced from 6,651 to 4,660, a decrease of approximately 30%
- Average latency reduced from 192.39 ms to 151.75 ms, approximately 21%
- p95 latency reduced from 964.81 ms to 675.33 ms, approximately 30%
- p99 latency reduced from 2.75 s to 1.99 s, approximately 28%
- Maximum latency reduced from 26.66 s to 6.41 s, approximately 76%
- HTTP failure rate remained 0.00% in both runs

These comparisons are observed development runs with the same 5k RPS target and 6 backend containers. The snapshot also shows the general Redis container at 77.41% CPU and the telemetry Redis at 25.12% CPU after splitting, suggesting Redis telemetry workload was separated successfully.

## Conclusion

- The 5k RPS development runs had 0% HTTP failures and 100% successful checks.
- Both 5k RPS development runs failed the strict dropped-iteration threshold, although the split-Redis run reduced dropped iterations from 6,651 to 4,660.
- Splitting telemetry Redis improved latency at 5k RPS, especially p95 and p99 latency.
- The 1,333 RPS production run with separate telemetry Redis was fully stable: 0 dropped iterations and 0% HTTP failures.
- The production run measured strong p95 latency of 36.80 ms and p99 latency of 52.48 ms.

## Recommended Next Steps

1. Keep separate telemetry Redis for telemetry buffering and queue isolation.
2. Retest 5k RPS with additional load-generator VUs or greater load-generator CPU to eliminate dropped iterations.
3. Repeat the split-Redis 5k RPS run with longer and repeated samples to verify latency and drop improvements.
4. Continue monitoring `tiot-redis-1` and `tiot-redis-telemetry-1` separately for CPU and memory saturation.
5. Monitor Caddy and backend CPU under the stable 1,333 RPS production load while increasing to higher known-safe targets.
