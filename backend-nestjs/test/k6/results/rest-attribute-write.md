# k6 REST Attribute Write — Result Report

## Test Summary

- **Test:** [rest-attribute-write.js](../scripts/rest-attribute-write.js)
- **Endpoint:** `POST /attributes/SHARED/devices/{deviceId}`
- **Payload:** 3 attribute records per request
- **Target rate:** 5,000 iterations/requests per second
- **Configured duration:** 5 minutes
- **Backend instances:** 7
- **Host:** Ryzen 7 5700X, 32 GB RAM; test host and k6 load generator were the same machine
- **Configured maximum VUs:** 6,000
- **Thresholds:** HTTP failure rate < 1%; check success rate > 99%; dropped iterations < 100

Both runs failed the configured thresholds. The second run increased the NestJS-to-PostgreSQL pool size from 10 to 15.

## Results Comparison

| Metric                 | Pool size 10 (default) |     Pool size 15 |
| ---------------------- | ---------------------: | ---------------: |
| HTTP requests          |                417,378 |          501,070 |
| Actual HTTP throughput |         1,356.88 req/s |   1,616.07 req/s |
| Completed iterations   |                417,377 |          501,069 |
| Dropped iterations     |              1,082,624 |          998,932 |
| HTTP failure rate      |       46.73% (195,065) | 70.33% (352,411) |
| Check success rate     |                 68.89% |           53.78% |
| Average HTTP duration  |                 4.02 s |           3.22 s |
| Median HTTP duration   |                 3.57 s |        267.59 ms |
| p90 HTTP duration      |                 9.29 s |          10.48 s |
| p95 HTTP duration      |                10.30 s |          12.79 s |
| p99 HTTP duration      |                11.49 s |          19.06 s |
| Maximum HTTP duration  |                22.85 s |          40.82 s |
| Maximum observed VUs   |                  6,000 |            6,000 |
| Threshold outcome      |                 Failed |           Failed |

### Pool Size 10 — Infrastructure Snapshot

| Service      |          CPU |         Memory usage / limit |
| ------------ | -----------: | ---------------------------: |
| Backends (7) | 28.75–41.66% | 115.5–131 MiB / 256 MiB each |
| PostgreSQL   |       59.76% |          208.5 MiB / 880 MiB |
| Caddy        |       24.71% |        834.9 MiB / 31.26 GiB |
| Worker       |        4.13% |          83.22 MiB / 256 MiB |

### Pool Size 15 — Infrastructure Snapshot

| Service      |         CPU |           Memory usage / limit |
| ------------ | ----------: | -----------------------------: |
| Backends (7) | 9.12–14.25% | 120.9–143.1 MiB / 256 MiB each |
| PostgreSQL   |      61.75% |            289.9 MiB / 880 MiB |
| Caddy        |      96.69% |          873.6 MiB / 31.26 GiB |
| Worker       |       3.34% |            81.69 MiB / 256 MiB |

These are point-in-time container snapshots from the test notes, not peak resource measurements.

## Failure Evidence

The backend logged PostgreSQL error `53300` (`too many clients already`) during the run. This indicates that PostgreSQL connection capacity was exhausted. The increased per-instance pool size did not resolve the failures; the second run had a higher HTTP failure rate, more dropped iterations remained, and p95/p99 latency increased.

## Conclusion

- Neither configuration sustained the requested 5,000 RPS. Observed throughput was about 1,357 RPS with pool size 10 and 1,616 RPS with pool size 15.
- Increasing the pool size from 10 to 15 improved observed request throughput by about 19%, but worsened the HTTP failure rate from 46.73% to 70.33% and increased tail latency.
- Both runs dropped close to one million iterations and failed all three k6 thresholds by a wide margin.
- The PostgreSQL `too many clients already` error points to database connection capacity as a constraint. Pool size should not be increased further without checking the database connection limit and total connections across all backend instances and other services.
- The second snapshot also shows Caddy at 96.69% CPU, so the proxy and the same-host k6 generator should be considered when interpreting the measured throughput.

## Source

The test configuration and thresholds are defined in [rest-attribute-write.js](../scripts/rest-attribute-write.js).
