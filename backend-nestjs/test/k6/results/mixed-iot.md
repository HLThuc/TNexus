# k6 Mixed IoT — Result Report

## Test Summary

- **Test:** [mixed-iot.js](../scripts/mixed-iot.js)
- **Workloads:** Telemetry writes (`POST /telemetry/devices/{deviceId}`) and attribute writes (`POST /attributes/SHARED/devices/{deviceId}`)
- **Devices:** 2,000
- **Telemetry payload:** 1 metric per request
- **Attribute payload:** 3 attribute records per request
- **Configured duration:** 10 minutes
- **Backend instances:** 4
- **Host:** Ryzen 7 5700X, 32 GB RAM; test host and k6 load generator were the same machine
- **Maximum configured VUs:** 4,000 or 120% of the target rate, whichever was higher
- **Thresholds:** HTTP failure rate < 1%; check success rate > 99%; dropped iterations < 100

## Results Comparison

| Run | Target RPS | Split | Telemetry RPS | Attribute RPS | HTTP requests | Actual RPS |    HTTP failures |  Checks | Dropped iterations | Avg latency | p95 latency | p99 latency | Threshold result           |
| --- | ---------: | ----- | ------------: | ------------: | ------------: | ---------: | ---------------: | ------: | -----------------: | ----------: | ----------: | ----------: | -------------------------- |
| 1   |      3,000 | 80/20 |      2,394.16 |        598.54 |     1,796,204 |   2,992.70 | 16.33% (293,461) |  83.66% |              3,801 |   123.87 ms |   292.83 ms |      3.12 s | Failed                     |
| 2   |      3,000 | 90/10 |      2,695.08 |        299.44 |     1,799,672 |   2,994.53 |            0.00% | 100.00% |                333 |    21.86 ms |    42.34 ms |   135.47 ms | Failed: dropped iterations |
| 3   |      2,500 | 90/10 |      2,248.32 |        249.81 |     1,500,001 |   2,498.14 |            0.00% | 100.00% |                  1 |    13.40 ms |    21.31 ms |    74.58 ms | Passed                     |

All runs completed 10-minute scenarios. The first run reached the target almost exactly, but failed due to telemetry queue overload and HTTP failures. The second run eliminated HTTP failures and reached 100% check success, but 333 iterations were dropped. The third run met all three thresholds and is the stable configuration demonstrated by these runs.

## Run 1 — 3,000 RPS, 80% Telemetry / 20% Attributes

### Infrastructure Snapshot

| Container       |     CPU |  Memory usage / limit | PIDs |
| --------------- | ------: | --------------------: | ---: |
| Backend 1       |  97.14% |   110.4 MiB / 256 MiB |   11 |
| Backend 2       | 117.81% |   107.7 MiB / 256 MiB |   11 |
| Backend 3       |  96.51% |     110 MiB / 256 MiB |   11 |
| Backend 4       | 120.10% |   110.6 MiB / 256 MiB |   11 |
| Worker          |  37.94% |   98.99 MiB / 256 MiB |   11 |
| PostgreSQL      |  61.99% |   182.7 MiB / 384 MiB |   70 |
| Caddy           | 114.57% | 128.7 MiB / 31.26 GiB |   25 |
| Redis           |  52.83% |   9.832 MiB / 256 MiB |    6 |
| Redis telemetry |  16.57% |   10.94 MiB / 256 MiB |    7 |
| Mosquitto       |   0.80% |   3.074 MiB / 128 MiB |    1 |
| Autoheal        |   0.00% |      604 KiB / 32 MiB |    2 |

### k6 Results

- Total HTTP requests: 1,796,204
- Actual throughput: 2,992.70 RPS
- Completed iterations: 1,796,202
- Dropped iterations: 3,801
- HTTP failure rate: 16.33% (293,461 of 1,796,204)
- Check success rate: 83.66%
- Maximum configured VUs: 2,547
- Active VUs reached: 2,430
- Average HTTP duration: 123.87 ms
- Median HTTP duration: 14.42 ms
- p95: 292.83 ms
- p99: 3.12 s
- Maximum: 4.94 s

The telemetry check failed for 293,461 requests, while the attribute check remained successful. The test logged:

> `503 Service Unavailable`, `TELEMETRY_QUEUE_FULL: System is currently experiencing high load. Please retry later.`

At this split, attribute writes directly participate in database writes and consume database connections. Telemetry writes are initially stored in Redis and later flushed to PostgreSQL by the worker, so database pressure from attribute writes delays telemetry flushing and can make the telemetry queue grow toward its limit.

### Threshold Result

- `http_req_failed`: failed
- `checks`: failed
- `dropped_iterations`: failed

## Run 2 — 3,000 RPS, 90% Telemetry / 10% Attributes

### Infrastructure Snapshot

| Container       |     CPU |  Memory usage / limit | PIDs |
| --------------- | ------: | --------------------: | ---: |
| Backend 1       | 115.87% |   108.2 MiB / 256 MiB |   11 |
| Backend 2       |  97.25% |   108.5 MiB / 256 MiB |   11 |
| Backend 3       | 100.63% |     107 MiB / 256 MiB |   11 |
| Backend 4       | 119.69% |   108.3 MiB / 256 MiB |   11 |
| Worker          |  55.46% |   99.32 MiB / 256 MiB |   11 |
| PostgreSQL      |  43.84% |   230.3 MiB / 384 MiB |   39 |
| Caddy           | 109.50% | 207.7 MiB / 31.26 GiB |   37 |
| Redis           |  58.09% |   9.363 MiB / 256 MiB |    6 |
| Redis telemetry |  19.48% |   7.988 MiB / 256 MiB |    9 |
| Mosquitto       |   1.01% |   3.832 MiB / 128 MiB |    1 |
| Autoheal        |   1.26% |    1.625 MiB / 32 MiB |    2 |

### k6 Results

- Total HTTP requests: 1,799,672
- Actual throughput: 2,994.53 RPS
- Completed iterations: 1,799,670
- Dropped iterations: 333
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Maximum configured VUs: 1,294
- Active VUs reached: 1,283
- Average HTTP duration: 21.86 ms
- Median HTTP duration: 8.78 ms
- p95: 42.34 ms
- p99: 135.47 ms
- Maximum: 3.60 s

Reducing attribute traffic from 20% to 10% removed the HTTP failures. Both telemetry and attribute checks passed. However, 333 iterations were dropped, so the test still exceeded the strict dropped-iteration threshold.

The infrastructure snapshot shows Caddy at 109.50% CPU and the four backends around 97–120% CPU. This indicates that the 3,000 RPS target remained demanding despite clean HTTP responses.

### Threshold Result

- `http_req_failed`: passed
- `checks`: passed
- `dropped_iterations`: failed

## Run 3 — 2,500 RPS, 90% Telemetry / 10% Attributes

### Infrastructure Snapshot

| Container       |     CPU |  Memory usage / limit | PIDs |
| --------------- | ------: | --------------------: | ---: |
| Backend 1       | 106.68% |   107.3 MiB / 256 MiB |   11 |
| Backend 2       |  91.39% |   107.7 MiB / 256 MiB |   11 |
| Backend 3       | 101.01% |   107.8 MiB / 256 MiB |   11 |
| Backend 4       |  97.79% |   108.2 MiB / 256 MiB |   11 |
| Worker          |  42.06% |   100.5 MiB / 256 MiB |   11 |
| PostgreSQL      |  33.97% |   234.1 MiB / 384 MiB |   41 |
| Caddy           |  84.83% | 182.1 MiB / 31.26 GiB |   37 |
| Redis           |  53.10% |   9.215 MiB / 256 MiB |    6 |
| Redis telemetry |  17.38% |   7.191 MiB / 256 MiB |    9 |
| Mosquitto       |   0.87% |    3.09 MiB / 128 MiB |    1 |
| Autoheal        |   6.10% |      616 KiB / 32 MiB |    2 |

### k6 Results

- Total HTTP requests: 1,500,001
- Actual throughput: 2,498.14 RPS
- Completed iterations: 1,499,999
- Dropped iterations: 1
- HTTP failure rate: 0.00%
- Check success: 100.00% (1,499,999 telemetry and attribute checks)
- Maximum configured VUs: 1,001
- Active VUs reached: 988
- Average HTTP duration: 13.40 ms
- Median HTTP duration: 5.27 ms
- p95: 21.31 ms
- p99: 74.58 ms
- Maximum: 3.22 s

The 2,500 RPS run passed all configured thresholds. Only one iteration was dropped, while all HTTP requests succeeded and all workload checks passed.

### Threshold Result

- `http_req_failed`: passed
- `checks`: passed
- `dropped_iterations`: passed

## Comparison and Analysis

- **80/20 split:** 16.33% HTTP failures and 3,801 dropped iterations. Telemetry queue fullness caused `503 TELEMETRY_QUEUE_FULL` responses.
- **90/10 split at 3,000 RPS:** 0.00% HTTP failures and 100% checks, but 333 dropped iterations. This run was HTTP-clean but did not sustain the complete target within the strict load-generator threshold.
- **90/10 split at 2,500 RPS:** 0.00% HTTP failures, 100% checks, and only 1 dropped iteration. This is the passing sustained-load configuration in the observed test set.
- Increasing the telemetry share reduced database write pressure by lowering attribute traffic from 600 RPS to approximately 300 RPS.
- Attribute writes are the more direct database-side workload, while telemetry writes buffer in Redis and are flushed asynchronously by the worker.
- Lowering the total target from 3,000 to 2,500 RPS reduced tail latency: p95 dropped from 42.34 ms to 21.31 ms and p99 dropped from 135.47 ms to 74.58 ms.
- The snapshots show Caddy and backend CPU near or above 100% in both 3,000 RPS runs. The 2,500 RPS run remained at about 84.83–106.68% across Caddy and backends.
- The pass/fail comparison reflects the four-backend same-host test environment, including k6 and Caddy on the same Ryzen host.

## Conclusion

- The stable demonstrated mixed workload is **2,500 RPS with 90% telemetry and 10% attributes**.
- At 2,500 RPS, the system produced approximately 2,248 telemetry RPS and 250 attribute RPS with no HTTP failures and no meaningful dropped-iteration pressure.
- The 3,000 RPS / 90–10 run was HTTP-stable but failed the strict dropped-iteration threshold, with 333 iterations dropped.
- The 3,000 RPS / 80–20 run was unstable: telemetry queue saturation produced 16.33% HTTP failures and 3,801 dropped iterations.
- Database pressure from direct attribute writes should be considered when increasing attribute traffic or the total mixed target.
- The same-host k6 generator and Caddy CPU should also be considered when interpreting the observed throughput and capacity boundary.

## Source

- [mixed-iot.js](../scripts/mixed-iot.js)
