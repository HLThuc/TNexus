# k6 Stress Breaking-Point Test Report

## Test Summary

- **Test:** `stress-breaking-point.js`
- **Workloads:** Telemetry writes (`POST /telemetry/devices/{deviceId}`) and attribute writes
- **Test hardware:** Ryzen 7 5700X, 32 GiB RAM; the load generator and services ran on the same PC for both workloads. Rate limiting was disabled.
- **Failure threshold:** greater than 1%

### Result Locations

- **Telemetry breaking-point results:** summarized in this report under [Telemetry Write Results](#telemetry-write-results).
- **Attribute breaking-point results:** summarized in this report under [Attribute Writes](#attribute-writes).
- **Attribute bottleneck investigation and `synchronous_commit` comparison benchmark:** included below in [Attribute Write Bottleneck Investigation](#attribute-write-bottleneck-investigation).

> Target RPS values are not equal to sustained backend throughput when k6 reports dropped iterations or load-generator saturation.

## Telemetry Write Results

### One Record per Request — 5 Backend Instances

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

### One Record per Request — 2 Backend Instances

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

### Five Records per Request — 2 Backend Instances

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

## Attribute Writes

These runs are not directly comparable to the telemetry-write runs above. All attribute runs documented here used 3 records per request. Each run reported a breaking stage at 1,500 target RPS, but actual throughput differed and all had dropped iterations.

### Attributes — 3 Records per Request, 1 Backend Instance

The first run used a 256 MiB backend memory limit. The second run used 512 MiB.

### Infrastructure Snapshot at 500 RPS (256 MiB run)

| Container       |    CPU | Memory usage | Memory limit | PIDs |
| --------------- | -----: | -----------: | -----------: | ---: |
| Backend         | 85.57% |    104.5 MiB |      256 MiB |   11 |
| Worker          |  5.69% |    79.43 MiB |      256 MiB |   11 |
| Caddy           | 17.26% |    399.4 MiB |    31.26 GiB |   27 |
| Redis           | 11.90% |    29.23 MiB |      256 MiB |    6 |
| Telemetry Redis |  0.33% |    5.504 MiB |      256 MiB |    7 |
| PostgreSQL      | 36.03% |    225.9 MiB |      384 MiB |   24 |
| Mosquitto       |  1.69% |     16.8 MiB |      128 MiB |    1 |
| Frontend        |  0.00% |    20.02 MiB |      256 MiB |   17 |
| Autoheal        |  0.01% |    7.184 MiB |       32 MiB |    2 |

### Stage Results

| Stage     | Target RPS | Requests | Actual RPS |  Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | ------: | -----------: |
| Warmup    |        500 |   14,984 |        499 |       0 |        0.00% |
| 1,000     |      1,000 |   79,648 |        664 |     790 |        0.99% |
| 1,500     |      1,500 |  141,979 |      1,183 |  67,614 |       47.62% |
| 1,800     |      1,800 |  185,982 |      1,550 | 112,731 |       60.61% |
| 2,000     |      2,000 |   56,995 |      1,900 |  31,310 |       54.93% |
| Ramp-down |          0 |   30,060 |      1,002 |  13,280 |       44.18% |

- **Breaking stage:** 1,500 RPS (the 1,000 RPS stage was at 0.99%, below the stated >1% threshold)
- **Actual throughput at breaking stage:** 1,183 RPS
- **Failure rate at breaking stage:** 47.62%
- **Failed requests:** 67,614

### HTTP Status Distribution

| Stage     |    201 |    502 |    503 | Other |
| --------- | -----: | -----: | -----: | ----: |
| Warmup    | 14,984 |      0 |      0 |     0 |
| 1,000     | 78,858 |      0 |    790 |     0 |
| 1,500     | 74,365 | 12,578 | 55,036 |     0 |
| 1,800     | 73,251 | 27,001 | 85,730 |     0 |
| 2,000     | 25,685 | 15,263 | 16,047 |     0 |
| Ramp-down | 16,780 |  1,918 | 11,362 |     0 |

### Load Generator

- Total HTTP requests: 509,649
- Completed iterations: 509,648
- Dropped iterations: 30,351
- Test duration: 7m30.5s
- Maximum VUs shown by summary: 0; k6 warned that it could not start all scheduled iterations.

### Attributes — 3 Records per Request, 1 Backend Instance (512 MiB run)

This repeat increased the backend memory limit from 256 MiB to 512 MiB.

| Stage     | Target RPS | Requests | Actual RPS |  Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | ------: | -----------: |
| Warmup    |        500 |   14,981 |        499 |       0 |        0.00% |
| 1,000     |      1,000 |   84,323 |        703 |       0 |        0.00% |
| 1,500     |      1,500 |  134,280 |      1,119 |  49,208 |       36.65% |
| 1,800     |      1,800 |  176,631 |      1,472 | 104,904 |       59.39% |
| 2,000     |      2,000 |   55,217 |      1,841 |  31,772 |       57.54% |
| Ramp-down |          0 |   18,977 |        633 |  12,785 |       67.37% |

- **Breaking stage:** 1,500 RPS
- **Actual throughput at breaking stage:** 1,119 RPS
- **Failure rate at breaking stage:** 36.65%
- **Failed requests:** 49,208
- Total HTTP requests: 484,410
- Completed iterations: 484,409
- Dropped iterations: 55,590
- Test duration: 7m30.1s
- k6 reached the 10,000 active-VU cap and warned that it could not start all scheduled iterations.

### Attributes — 3 Records per Request, 5 Backend Instances

#### Infrastructure Snapshot

| Container  |    CPU | Memory usage | Memory limit | PIDs |
| ---------- | -----: | -----------: | -----------: | ---: |
| Backend 1  | 32.11% |    106.8 MiB |      256 MiB |   11 |
| Backend 2  | 35.66% |    91.45 MiB |      256 MiB |   11 |
| Backend 3  | 33.95% |    109.1 MiB |      256 MiB |   11 |
| Backend 4  | 44.59% |    91.24 MiB |      256 MiB |   11 |
| Backend 5  | 39.74% |    105.5 MiB |      256 MiB |   11 |
| Worker     |  5.33% |    83.85 MiB |      256 MiB |   11 |
| Caddy      | 39.99% |    220.7 MiB |    31.26 GiB |   22 |
| Redis      | 13.67% |    29.02 MiB |      256 MiB |    6 |
| PostgreSQL | 55.85% |    225.7 MiB |      384 MiB |   84 |
| Mosquitto  |  1.27% |    17.54 MiB |      128 MiB |    1 |
| Autoheal   |  0.42% |    7.168 MiB |       32 MiB |    2 |

#### Stage Results

| Stage     | Target RPS | Requests | Actual RPS | Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | -----: | -----------: |
| Warmup    |        500 |   14,985 |        500 |      0 |        0.00% |
| 1,000     |      1,000 |   87,505 |        729 |      0 |        0.00% |
| 1,500     |      1,500 |  123,518 |      1,029 | 32,107 |       25.99% |
| 1,800     |      1,800 |  163,201 |      1,360 | 67,137 |       41.14% |
| 2,000     |      2,000 |   47,945 |      1,598 | 24,156 |       50.38% |
| Ramp-down |          0 |   24,607 |        820 |  9,096 |       36.97% |

- **Breaking stage:** 1,500 RPS
- **Actual throughput at breaking stage:** 1,029 RPS
- **Failure rate at breaking stage:** 25.99%
- **Failed requests:** 32,107
- Total HTTP requests: 461,762
- Completed iterations: 461,761
- Dropped iterations: 78,238
- k6 reached the 10,000 active-VU cap and warned that it could not start all scheduled iterations.

## Attribute Write Bottleneck Investigation

This investigation is separate from the breaking-point runs above. It used its own benchmarks to compare the initial attribute-write behavior and an `synchronous_commit` comparison test with PostgreSQL `synchronous_commit` disabled. Do not combine these measurements with the breaking-point stage results as if they were one run.

### Initial Findings

Increasing backend memory, scaling from one to five backend instances, changing the connection-pool size, and reducing payload size had little effect on throughput in the initial benchmarks. This suggested investigating shared dependencies rather than treating backend instance count as the only constraint.

| Initial configuration               | Actual RPS | Failure rate |
| ----------------------------------- | ---------: | -----------: |
| 1 backend, 256 MB                   |        664 |        0.99% |
| 1 backend, 512 MB                   |        703 |           0% |
| 1 backend, 512 MB, 1 record/request |        702 |           0% |
| 5 backends, pool size 15            |        729 |           0% |
| 5 backends, pool size 8             |        720 |           0% |

PostgreSQL activity snapshots during load showed WAL-related waits:

| Wait event | Type   | Description                         |
| ---------- | ------ | ----------------------------------- |
| `WALWrite` | LWLock | WAL writing coordination contention |
| `WALSync`  | IO     | WAL synchronization wait            |

Backend instrumentation also showed that database transaction duration contributed materially to request latency. These observations led to testing synchronous WAL commit waiting as a possible major contributor.

### `synchronous_commit` comparison Test: PostgreSQL `synchronous_commit`

The test disabled synchronous commit and reloaded PostgreSQL configuration:

```sql
ALTER SYSTEM SET synchronous_commit = off;
SELECT pg_reload_conf();
```

With this setting, PostgreSQL can acknowledge a commit before the corresponding WAL records have been flushed to durable storage.

| Target RPS | Before: Actual RPS | Before: Failure rate | After: Actual RPS | After: Failure rate |
| ---------: | -----------------: | -------------------: | ----------------: | ------------------: |
|        500 |                  — |                    — |               500 |                  0% |
|      1,000 |                720 |                   0% |               750 |                  0% |
|      1,500 |              1,052 |               24.67% |             1,250 |                  0% |
|      1,800 |              1,398 |               43.20% |             1,650 |                  0% |
|      2,000 |              1,525 |               50.34% |             1,900 |                  0% |
|  Ramp-down |                  — |                    — |             1,002 |                  0% |

#### Post-change stage results (`synchronous_commit = off`)

| Stage     | Target RPS | Requests | Actual RPS | Failed | Failure rate |
| --------- | ---------: | -------: | ---------: | -----: | -----------: |
| Warmup    |        500 |   14,986 |        500 |      0 |        0.00% |
| 1,000     |      1,000 |   89,986 |        750 |      0 |        0.00% |
| 1,500     |      1,500 |  149,986 |      1,250 |      0 |        0.00% |
| 1,800     |      1,800 |  197,991 |      1,650 |      0 |        0.00% |
| 2,000     |      2,000 |   56,996 |      1,900 |      0 |        0.00% |
| Ramp-down |          0 |   30,054 |      1,002 |      0 |        0.00% |

Post-change run details:

- Total HTTP requests: 540,000
- Total iterations: 539,999
- Failed requests: 0; all measured stages had 0.00% failures
- Dropped iterations: 0
- Maximum VUs reported: 0 (k6 summary showed 0/2,000 VUs)
- Test duration: 7m 30.1s
- Observed database transaction duration decreased from 2–36 ms to approximately 1–2 ms.

No breaking point was detected through the highest tested target of 2,000 RPS. The `synchronous_commit` comparison results support synchronous WAL commit waiting as a major contributor to the observed attribute-write bottleneck, but do not establish that it is the only bottleneck or define maximum system capacity.

> **Not a default setting:** `synchronous_commit = off` was used only for this benchmark and will not be enabled in the default configuration. It reduces commit durability: recently acknowledged transactions may be lost after a database or operating-system crash if their WAL records have not yet been flushed to durable storage.

## Comparison

| Configuration                                                          | Breaking target | Actual throughput at breaking stage | Failure rate | Dropped iterations |
| ---------------------------------------------------------------------- | --------------: | ----------------------------------: | -----------: | -----------------: |
| Telemetry: 1 record/save, 5 backends                                   |       6,000 RPS |                           4,831 RPS |       19.16% |            223,717 |
| Telemetry: 1 record/save, 2 backends                                   |       3,000 RPS |                           2,208 RPS |        1.01% |            499,268 |
| Telemetry: 5 records/save, 2 backends                                  |       1,800 RPS |                           1,750 RPS |        6.20% |                  0 |
| Attributes: 3 records/request, 1 backend (256 MiB)                     |       1,500 RPS |                           1,183 RPS |       47.62% |             30,351 |
| Attributes: 3 records/request, 1 backend (512 MiB)                     |       1,500 RPS |                           1,119 RPS |       36.65% |             55,590 |
| Attributes: 3 records/request, 5 backends                              |       1,500 RPS |                           1,029 RPS |       25.99% |             78,238 |
| Attributes `synchronous_commit` comparison: `synchronous_commit = off` |    Not detected |           1,900 RPS at 2,000 target |        0.00% |                  0 |

### `synchronous_commit` comparison Result in Context

A separate diagnostic benchmark was conducted with `synchronous_commit = off` to evaluate the impact of PostgreSQL synchronous WAL commit waiting.

| Configuration                    | Target RPS | Actual RPS | Failure rate | Dropped iterations |
| -------------------------------- | ---------- | ---------- | ------------ | ------------------ |
| Default PostgreSQL configuration | 1,500      | 1,052      | 24.67%       | —                  |
| `synchronous_commit = off`       | 2,000      | 1,900      | 0%           | 0                  |

The diagnostic benchmark sustained 2,000 target RPS without failures or dropped iterations. This provided additional evidence that synchronous WAL commit waiting was a significant contributor to the Attribute Write API bottleneck.

This configuration was used exclusively for bottleneck investigation, not production deployment.

### Key Findings

- For telemetry writes, scaling from 2 to 5 backend instances raised measured throughput. The 5-instance run had no failures through 5k target RPS, while the 2-instance run crossed the >1% threshold at 3k.
- The telemetry 5-record batching workload crossed the threshold at 1.8k target RPS with 2 backends. Worker CPU was 85.62% in the recorded snapshot, higher than Caddy at 77.07%; this is consistent with worker-side pressure but does not by itself prove the bottleneck.
- In the default-configuration attribute breaking-point runs, both one-backend memory limits and the five-backend configuration crossed the threshold at 1.5k target RPS. Each had dropped iterations, so the actual RPS results need caution.
- In the separate `synchronous_commit = off` `synchronous_commit` comparison run, no breaking point was detected through 2,000 target RPS, with 1,900 actual RPS and zero failures or dropped iterations. This supports WAL commit waiting as a significant contributor in that test, but the durability trade-off means this is not the default configuration.
- Treat actual RPS as observed test throughput, not definitive backend capacity, particularly for scenarios with dropped iterations. The 5-record telemetry run and the `synchronous_commit` comparison run reported zero dropped iterations.

## Conclusion

The benchmarks show different bottlenecks across the two write workloads.

- **Telemetry Write:** Performance scales with backend capacity and records per request. The configuration with 5 backend instances and 1 record per request maintained a failure rate below 1% through the 5,500 RPS stage, while the 2-backend configurations degraded at lower loads. Processing multiple records per request also increased worker resource pressure.
- **Attribute Write:** Scaling backend instances or increasing PostgreSQL memory did not resolve the throughput limitation. PostgreSQL's WAL commit path was identified as a significant bottleneck candidate. The diagnostic test with `synchronous_commit=off` substantially reduced transaction time and eliminated failures within the tested range.
- **Overall:** Telemetry performance is primarily constrained by application-side processing capacity, while attribute writes are more affected by PostgreSQL commit latency. The `synchronous_commit=off` result is diagnostic only; production capacity must still be evaluated using the default durability configuration.

These results provide a baseline for further optimization, but actual capacity should be validated on a setup where the load generator does not compete with the services for resources.
