# k6 Stress Breaking-Point Test Report

## Test Summary

- **Test:** `stress-breaking-point.js`
- **Workload:** Telemetry writes (`POST /telemetry/devices/{deviceId}`)
- **Workload configurations compared:**
  - 1 telemetry record per save request — 5 backend instances
  - 1 telemetry record per save request — 2 backend instances
  - 5 telemetry records per save request — 2 backend instances
- **Failure threshold:** greater than 1%
- **Source result:** [`stress-breaking-point.txt`](./stress-breaking-point.txt)

> Target RPS values are not equal to sustained backend throughput when k6 reports dropped iterations or load-generator saturation.

## 1 Record per Save Request — 5 Backend Instances

### Infrastructure Snapshot at 5.5k RPS

| Container  |     CPU | Memory usage | Memory limit | PIDs |
| ---------- | ------: | -----------: | -----------: | ---: |
| Frontend   |   0.00% |    12.66 MiB |      256 MiB |   17 |
| Caddy      | 200.41% |    1.848 GiB |    31.26 GiB |   45 |
| Mosquitto  |   0.02% |    3.082 MiB |      128 MiB |    1 |
| Autoheal   |   7.68% |    1.469 MiB |       32 MiB |    3 |
| Redis      |  66.30% |    12.62 MiB |      256 MiB |   11 |
| PostgreSQL |  29.41% |    176.2 MiB |      384 MiB |   17 |
| Worker     |  70.29% |    99.23 MiB |      256 MiB |   11 |
| Backend 1  | 129.88% |    130.8 MiB |      256 MiB |   14 |
| Backend 2  | 132.02% |    130.4 MiB |      256 MiB |   13 |
| Backend 3  | 134.59% |    100.7 MiB |      256 MiB |   13 |
| Backend 4  | 131.53% |    132.9 MiB |      256 MiB |   16 |
| Backend 5  | 129.88% |    137.6 MiB |      256 MiB |   13 |

### Stage Results

| Stage     | Target RPS | Requests | Actual RPS | Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | -----: | -----------: |
| 3000      |      3,000 |  129,745 |      2,883 |      0 |        0.00% |
| 4000      |      4,000 |  157,462 |      3,499 |      0 |        0.00% |
| 4500      |      4,500 |  191,235 |      4,250 |      0 |        0.00% |
| 5000      |      5,000 |  213,732 |      4,750 |      0 |        0.00% |
| 5500      |      5,500 |  220,322 |      4,896 |    761 |        0.35% |
| 6000      |      6,000 |  217,375 |      4,831 | 41,651 |       19.16% |
| 6500      |      6,500 |  195,919 |      4,354 |  1,742 |        0.89% |
| 7000      |      7,000 |  243,630 |      5,414 | 99,250 |       40.74% |
| Ramp-down |          0 |   89,362 |      2,979 |    855 |        0.96% |

- **Breaking stage:** 6,000 RPS
- **Actual throughput at breaking stage:** 4,831 RPS
- **Failure rate at breaking stage:** 19.16%
- **Failed requests:** 41,651
- **Peak measured throughput:** 5,414 RPS at 7,000 RPS target

### HTTP Status Distribution

| Stage     |     201 |   502 |    503 | Other |
| --------- | ------: | ----: | -----: | ----: |
| 3000      | 129,745 |     0 |      0 |     0 |
| 4000      | 157,462 |     0 |      0 |     0 |
| 4500      | 191,235 |     0 |      0 |     0 |
| 5000      | 213,732 |     0 |      0 |     0 |
| 5500      | 219,561 |   707 |      0 |    54 |
| 6000      | 175,724 | 1,082 | 39,986 |   583 |
| 6500      | 194,177 | 1,487 |      0 |   255 |
| 7000      | 144,380 | 3,639 | 95,611 |     0 |
| Ramp-down |  88,507 |   855 |      0 |     0 |

### Load Generator

- Total HTTP requests: 1,658,783
- Completed iterations: 1,658,782
- Dropped iterations: 223,717
- Test duration: 6m31.0s
- Maximum VUs shown by summary: 0

At 6k RPS, worker, Redis, and PostgreSQL remained stable. The telemetry buffer queue remained below 1k records and did not grow toward the 25k limit. The flush of 500 records was measured at approximately 70–80 ms.

## 1 Record per Save Request — 2 Backend Instances

### Infrastructure Snapshot at 4.4k RPS

| Container  |     CPU | Memory usage | Memory limit | PIDs |
| ---------- | ------: | -----------: | -----------: | ---: |
| Backend 1  | 137.92% |      135 MiB |      256 MiB |   19 |
| Backend 2  | 133.36% |    136.8 MiB |      256 MiB |   13 |
| Worker     |  32.08% |    97.92 MiB |      256 MiB |   11 |
| Redis      |  45.28% |     11.8 MiB |      256 MiB |   11 |
| PostgreSQL |  20.36% |    164.5 MiB |      384 MiB |   11 |
| Frontend   |   0.00% |    12.66 MiB |      256 MiB |   17 |
| Caddy      | 182.36% |    1.028 GiB |    31.26 GiB |   45 |
| Mosquitto  |   0.02% |    3.055 MiB |      128 MiB |    1 |
| Autoheal   |   0.00% |      620 KiB |       32 MiB |    2 |

### Stage Results

| Stage     | Target RPS | Requests | Actual RPS |  Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | ------: | -----------: |
| 3000      |      3,000 |   99,370 |      2,208 |   1,007 |        1.01% |
| 4000      |      4,000 |  129,895 |      2,887 |  50,234 |       38.67% |
| 4500      |      4,500 |  158,394 |      3,520 |  68,720 |       43.39% |
| 5000      |      5,000 |  160,042 |      3,556 |  72,597 |       45.36% |
| 5500      |      5,500 |  174,185 |      3,871 |  95,068 |       54.58% |
| 6000      |      6,000 |  191,021 |      4,245 | 114,954 |       60.18% |
| 6500      |      6,500 |  191,825 |      4,263 |  98,764 |       51.49% |
| 7000      |      7,000 |  189,329 |      4,207 | 101,929 |       53.84% |
| Ramp-down |          0 |   89,170 |      2,972 |  44,490 |       49.89% |

- **Breaking stage:** 3,000 RPS
- **Actual throughput at breaking stage:** 2,208 RPS
- **Failure rate at breaking stage:** 1.01%
- **Failed requests:** 1,007
- At 4k RPS and above, failure rates increased to 38.67%–60.18%

### HTTP Status Distribution

| Stage     |    201 |    502 |     503 | Other |
| --------- | -----: | -----: | ------: | ----: |
| 3000      | 98,363 |    682 |       0 |   325 |
| 4000      | 79,661 |    487 |  49,735 |    12 |
| 4500      | 89,674 |  6,101 |  62,554 |    65 |
| 5000      | 87,445 |  6,025 |  66,528 |    44 |
| 5500      | 79,117 | 14,460 |  80,608 |     0 |
| 6000      | 76,067 |  5,377 | 109,569 |     8 |
| 6500      | 93,061 |  7,435 |  91,323 |     6 |
| 7000      | 87,400 |  7,560 |  94,361 |     8 |
| Ramp-down | 44,680 |  1,974 |  42,516 |     0 |

### Load Generator

- Total HTTP requests: 1,383,232
- Completed iterations: 1,383,231
- Dropped iterations: 499,268
- Test duration: 6m51.3s

This run has a much larger dropped-iteration count than the 5-instance run, so actual backend throughput is particularly uncertain.

## 5 Records per Save Request — 2 Backend Instances

### Infrastructure Snapshot at 1.8k RPS

| Container  |     CPU | Memory usage | Memory limit | PIDs |
| ---------- | ------: | -----------: | -----------: | ---: |
| Backend 1  | 122.28% |    106.4 MiB |      256 MiB |   19 |
| Backend 2  | 122.16% |      105 MiB |      256 MiB |   15 |
| Worker     |  85.62% |    101.7 MiB |      256 MiB |   11 |
| Redis      |  51.65% |    17.73 MiB |      256 MiB |   11 |
| PostgreSQL |  42.86% |    171.1 MiB |      384 MiB |   11 |
| Frontend   |   0.00% |    12.66 MiB |      256 MiB |   17 |
| Caddy      |  77.07% |    286.5 MiB |    31.26 GiB |   45 |
| Mosquitto  |   0.02% |    3.055 MiB |      128 MiB |    1 |
| Autoheal   |   0.00% |      648 KiB |       32 MiB |    2 |

### Stage Results

| Stage     | Target RPS | Requests | Actual RPS | Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | -----: | -----------: |
| Warmup    |      1,500 |   44,959 |      1,499 |      0 |        0.00% |
| 1600      |      1,600 |  185,997 |      1,550 |      1 |        0.00% |
| 1700      |      1,700 |  197,998 |      1,650 |      0 |        0.00% |
| 1800      |      1,800 |  209,997 |      1,750 | 13,028 |        6.20% |
| 2000      |      2,000 |   56,993 |      1,900 |  4,774 |        8.38% |
| Ramp-down |          0 |   30,055 |      1,002 |    586 |        1.95% |

- **Breaking stage:** 1,800 RPS
- **Actual throughput at breaking stage:** 1,750 RPS
- **Failure rate at breaking stage:** 6.20%
- **Failed requests:** 13,028
- At 2,000 RPS target: 8.38% failures and 1,900 RPS actual throughput

### HTTP Status Distribution

| Stage     |     201 | 502 |    503 | Other |
| --------- | ------: | --: | -----: | ----: |
| Warmup    |  44,959 |   0 |      0 |     0 |
| 1600      | 185,996 |   1 |      0 |     0 |
| 1700      | 197,998 |   0 |      0 |     0 |
| 1800      | 196,969 |   0 | 13,028 |     0 |
| 2000      |  52,219 |   0 |  4,774 |     0 |
| Ramp-down |  29,469 |   0 |    586 |     0 |

### Load Generator

- Total HTTP requests: 726,000
- Completed iterations: 725,999
- Dropped iterations: 0
- Test duration: 7m30.1s

This scenario did not show dropped iterations. The observed worker bottleneck is consistent with the 85.62% worker CPU, while Redis and PostgreSQL remain below their resource limits.

## Comparison

| Configuration              | Breaking target | Actual throughput at breaking stage | Failure rate | Dropped iterations |
| -------------------------- | --------------: | ----------------------------------: | -----------: | -----------------: |
| 1 record/save, 5 backends  |       6,000 RPS |                           4,831 RPS |       19.16% |            223,717 |
| 1 record/save, 2 backends  |       3,000 RPS |                           2,208 RPS |        1.01% |            499,268 |
| 5 records/save, 2 backends |       1,800 RPS |                           1,750 RPS |        6.20% |                  0 |

### Key Findings

- Scaling from 2 to 5 backend instances substantially raised the stable and breaking-point throughput for single-record telemetry writes.
- The 5-backend run remained error-free through 5k RPS and reached the 1% breaking threshold at 6k RPS.
- The 2-backend, single-record run crossed the threshold at 3k RPS and showed severe degradation from 4k RPS.
- The 5-record batching workload breaks at 1.8k RPS with 2 backends, which indicates worker-side processing became the limiting layer.
- In the 5-record run, worker CPU reached 85.62% while Caddy CPU was only 77.07%; this differs from the one-record runs, where Caddy/backend reverse-proxy and Node.js capacity were more prominent.
- Both the 5-instance and 2-instance one-record runs were affected by dropped iterations, so target RPS should not be treated as confirmed backend throughput.

## Conclusion

- **Best observed configuration:** 5 backend instances with 1 record per save request
- **Highest measured capacity before the 1% threshold:** approximately 5k RPS with no failures
- **Best-run breaking stage:** 6k RPS with 19.16% failures
- **Most constrained configuration:** 5 records per save request with 2 backend instances
- **Breaking stage for constrained configuration:** 1.8k RPS with 6.20% failures
