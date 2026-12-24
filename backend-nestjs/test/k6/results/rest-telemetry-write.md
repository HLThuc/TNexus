# k6 REST Telemetry Sustained-Load Test Report

> **Optimization in progress:** This report records benchmark runs taken while telemetry-write optimizations were being developed. Each run represents the code and configuration used at that point in the optimization process. The runs were not all executed against one shared code version, so results should be read as a progression of experiments—not as a controlled comparison of identical application code. Compare runs directly only when their workload, environment, and code version are known to match.

## Test Summary

- **Test:** `rest-telemetry-write.js`
- **Workload:** Telemetry writes (`POST /telemetry/devices/{deviceId}`)
- **Payload:** Varies by run; 1 record/request in the 5k RPS runs and 5 records/request in the 1,333 RPS production run
- **Duration:** 10 minutes per sustained-load run
- **Primary comparison:** 1 Redis container vs separate main and telemetry Redis containers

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

## Latest Optimized Rerun — 4.5k RPS, 1 Record per Request

### Environment

- Request payload: 1 telemetry record per HTTP request (`1 rc/rq`)
- Target rate: 4,500 RPS
- Duration: 10 minutes
- Redis topology: separate general Redis and telemetry Redis containers
- Host: Ryzen 7 5700X, 32 GB RAM
- k6 load generator: Ryzen 5 5600H, 16 GB RAM

The reruns cover 6 and 7 backend instances. The second 6-backend run and both 7-backend runs show the effect of load variability and added backend capacity.

### 6 Backend Instances

#### Run 1

- HTTP requests: 2,692,683
- Actual throughput: 4,484.54 RPS
- Dropped iterations: 7,321
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Average latency: 204.71 ms
- p95 latency: 1.09 s
- p99 latency: 2.77 s
- Maximum latency: 5.78 s
- Maximum VUs: 3,669

At the test snapshot, Caddy CPU reached 228.72%, Redis reached 72%, and the six backend instances reached approximately 114–123% CPU each. PostgreSQL remained at 28.78% CPU. The worker was at 71.27% CPU.

#### Run 2

- HTTP requests: 2,636,594
- Actual throughput: 4,391.73 RPS
- Dropped iterations: 63,410
- HTTP failure rate: 0.99% (26,288 failures)
- Check success rate: 99.34% (51,606 failed checks out of 7,909,779)
- Average latency: 918.12 ms
- Expected-response average: 692.39 ms
- p95 latency: 5.27 s
- p99 latency: 13.04 s
- Maximum latency: 60 s
- Maximum VUs: 5,400

This run was unstable: 26,288 telemetry requests failed, and dropped iterations increased to 63,410. The HTTP failure and check thresholds still passed only because k6's configured failure threshold is 1% and the measured result was 0.99%, but it is operationally close to the threshold and should not be considered stable.

### 7 Backend Instances

#### Run 1

- HTTP requests: 2,695,121
- Actual throughput: 4,489.59 RPS
- Dropped iterations: 4,884
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Average latency: 91.23 ms
- p95 latency: 239.43 ms
- p99 latency: 1.01 s
- Maximum latency: 5 s
- Maximum VUs: 3,029

At the snapshot, Caddy CPU was 160.76%, compared with 228.72% in the 6-backend first run. Redis general CPU was 81.88%, while telemetry Redis CPU was 25.65%. PostgreSQL remained at 28.93% and worker CPU was 66.15%. Individual backend CPU varied from 75.40% to 123.48%.

#### Run 2

- HTTP requests: 2,684,307
- Actual throughput: 4,472.11 RPS
- Dropped iterations: 15,697
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Average latency: 96.96 ms
- p95 latency: 296.50 ms
- p99 latency: 1.28 s
- Maximum latency: 7.06 s
- Maximum VUs: 5,400

The second 7-backend run remained failure-free but had higher latency and more dropped iterations than the first run.

### 7 Backend Instances with Local Cache

- HTTP requests: 2,690,458
- Actual throughput: 4,483.20 RPS
- Dropped iterations: 9,546
- HTTP failure rate: 0.00%
- Check success rate: 100.00%
- Average latency: 33.46 ms
- p95 latency: 70.23 ms
- p99 latency: 256.14 ms
- Maximum latency: 6.73 s
- Maximum VUs: 3,921
- Devices used: 2,000

The local-cache run was the most stable and lowest-latency 4.5k RPS configuration. It eliminated HTTP failures and reduced average latency from approximately 91–97 ms in the 7-backend runs to 33.46 ms.

At its snapshot, Caddy CPU was 157.43%, general Redis CPU was 60.48%, telemetry Redis CPU was 27.58%, worker CPU was 69.77%, and PostgreSQL CPU was 29%. Backend CPU varied from 51.28% to 109.44%.

### Benchmark Detail

| Run                      |    Checks succeeded | Checks failed | HTTP requests | HTTP RPS | Dropped iterations | Iteration RPS | Max VUs | p99.9 latency | Network received | Network sent |
| ------------------------ | ------------------: | ------------: | ------------: | -------: | -----------------: | ------------: | ------: | ------------: | ---------------: | -----------: |
| 6 backends, run 1        | 8,078,046 / 100.00% |             0 |     2,692,683 | 4,484.54 |              7,321 |      4,484.54 |   3,669 |        4.02 s |           692 MB |       1.1 GB |
| 6 backends, run 2        |  7,858,173 / 99.34% |        51,606 |     2,636,594 | 4,391.73 |             63,410 |      4,391.72 |   5,400 |       52.56 s |           673 MB |       1.1 GB |
| 7 backends, run 1        | 8,085,360 / 100.00% |             0 |     2,695,121 | 4,489.59 |              4,884 |      4,489.59 |   3,029 |        3.42 s |           693 MB |       1.1 GB |
| 7 backends, run 2        | 8,052,918 / 100.00% |             0 |     2,684,307 | 4,472.11 |             15,697 |      4,472.11 |   5,400 |        3.36 s |           690 MB |       1.1 GB |
| 7 backends + local cache | 8,071,371 / 100.00% |             0 |     2,690,458 | 4,483.20 |              9,546 |      4,483.19 |   3,921 |        2.52 s |           691 MB |       1.1 GB |

#### HTTP Latency Percentiles

| Run                      |   Average |     Min |    Median |       p90 |       p95 |       p99 |   p99.9 | Maximum |
| ------------------------ | --------: | ------: | --------: | --------: | --------: | --------: | ------: | ------: |
| 6 backends, run 1        | 204.71 ms | 3.93 ms |  77.80 ms | 314.13 ms |    1.09 s |    2.77 s |  4.02 s |  5.78 s |
| 6 backends, run 2        | 918.12 ms | 4.23 ms | 117.73 ms |    3.33 s |    5.27 s |   13.04 s | 52.56 s |    60 s |
| 7 backends, run 1        |  91.23 ms | 3.50 ms |  51.40 ms | 121.17 ms | 239.43 ms |    1.01 s |  3.42 s |     5 s |
| 7 backends, run 2        |  96.96 ms | 3.74 ms |  46.40 ms | 126.33 ms | 296.50 ms |    1.28 s |  3.36 s |  7.06 s |
| 7 backends + local cache |  33.46 ms | 2.55 ms |  14.75 ms |  49.48 ms |  70.23 ms | 256.14 ms |  2.52 s |  6.73 s |

#### Check and Threshold Detail

| Run                      | Telemetry 2xx                             | Not 429 | Not 500                                   | HTTP failure threshold | Check threshold |
| ------------------------ | ----------------------------------------- | ------- | ----------------------------------------- | ---------------------- | --------------- |
| 6 backends, run 1        | Passed                                    | Passed  | Passed                                    | Passed, 0.00%          | Passed, 100.00% |
| 6 backends, run 2        | 99.00% — 2,610,305 passed / 26,288 failed | Passed  | 99.00% — 2,611,275 passed / 25,318 failed | Passed, 0.99%          | Passed, 99.34%  |
| 7 backends, run 1        | Passed                                    | Passed  | Passed                                    | Passed, 0.00%          | Passed, 100.00% |
| 7 backends, run 2        | Passed                                    | Passed  | Passed                                    | Passed, 0.00%          | Passed, 100.00% |
| 7 backends + local cache | Passed                                    | Passed  | Passed                                    | Passed, 0.00%          | Passed, 100.00% |

Note: k6 reported 26,288 HTTP failures in the second 6-backend run, while the result text shows 25,318 failures for the `not 500` check. These numbers differ because they measure overlapping but distinct failed-response/check categories.
