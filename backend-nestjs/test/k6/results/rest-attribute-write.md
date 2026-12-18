# k6 REST Attribute Write — Result Report

## Test Summary

- **Test:** [rest-attribute-write.js](../scripts/rest-attribute-write.js)
- **Endpoint:** `POST /attributes/SHARED/devices/{deviceId}`
- **Payload:** 3 attribute records per request
- **Target rate:** 5,000 iterations/requests per second
- **Configured duration:** 5 minutes
- **Backend instances:** 1 in Run 1; 7 in Runs 2 and 3
- **Host:** Ryzen 7 5700X, 32 GB RAM; test host and k6 load generator were the same machine
- **Configured maximum VUs:** 6,000
- **Thresholds:** HTTP failure rate < 1%; check success rate > 99%; dropped iterations < 100

All three runs failed the configured thresholds. Run 1 used pool size 15 with one backend instance. Runs 2 and 3 used pool sizes of 10 and 15 respectively with seven backend instances.

## Results Comparison

| Metric                 | Run 1: Pool size 15, 1 backend | Run 2: Pool size 10, 7 backends | Run 3: Pool size 15, 7 backends |
| ---------------------- | -----------------------------: | ------------------------------: | ------------------------------: |
| HTTP requests          |                        609,380 |                         417,378 |                         501,070 |
| Actual HTTP throughput |                     1,927.08/s |                      1,356.88/s |                      1,616.07/s |
| Completed iterations   |                        609,379 |                         417,377 |                         501,069 |
| Dropped iterations     |                        890,626 |                       1,082,624 |                         998,932 |
| HTTP failure rate      |      92.91% (566,176 failures) |       46.73% (195,065 failures) |       70.33% (352,411 failures) |
| Check success rate     |                         57.49% |                          68.89% |                          53.78% |
| Average HTTP duration  |                         2.68 s |                          4.02 s |                          3.22 s |
| Median HTTP duration   |                         2.85 s |                          3.57 s |                       267.59 ms |
| p90 HTTP duration      |                         3.30 s |                          9.29 s |                         10.48 s |
| p95 HTTP duration      |                         6.16 s |                         10.30 s |                         12.79 s |
| p99 HTTP duration      |                        15.59 s |                         11.49 s |                         19.06 s |
| p99.9 HTTP duration    |                        58.22 s |                               — |                               — |
| Maximum HTTP duration  |                           60 s |                         22.85 s |                         40.82 s |
| Maximum observed VUs   |                          6,000 |                           6,000 |                           6,000 |
| Threshold outcome      |                         Failed |                          Failed |                          Failed |

Run 1 lasted 5 minutes 16.2 seconds, including the k6 startup/reporting interval. It reached 609,380 HTTP requests and 609,379 completed iterations, but 890,626 iterations were dropped. Although observed throughput was higher than in Runs 2 and 3, it cannot be interpreted as a healthy one-instance capacity result because 92.91% of HTTP requests failed and all three thresholds failed.

### Run 1 — Pool Size 15, One-Backend Infrastructure Snapshot

| Container       |     CPU |  Memory usage / limit | PIDs |
| --------------- | ------: | --------------------: | ---: |
| Backend         | 123.03% |   112.1 MiB / 256 MiB |   16 |
| Worker          |   0.13% |   82.38 MiB / 256 MiB |   11 |
| PostgreSQL      |   0.00% |   33.51 MiB / 384 MiB |   10 |
| Redis telemetry |   2.90% |   5.203 MiB / 256 MiB |    7 |
| Redis           |  10.73% |   7.457 MiB / 256 MiB |    6 |
| Caddy           |  98.85% | 844.2 MiB / 31.26 GiB |   67 |
| Mosquitto       |   0.02% |   3.039 MiB / 128 MiB |    1 |
| Autoheal        |   0.00% |      644 KiB / 32 MiB |    2 |

### Run 2 — Pool Size 10, Seven-Backend Infrastructure Snapshot

| Service      |          CPU |         Memory usage / limit |
| ------------ | -----------: | ---------------------------: |
| Backends (7) | 28.75–41.66% | 115.5–131 MiB / 256 MiB each |
| PostgreSQL   |       59.76% |          208.5 MiB / 880 MiB |
| Caddy        |       24.71% |        834.9 MiB / 31.26 GiB |
| Worker       |        4.13% |          83.22 MiB / 256 MiB |

### Run 3 — Pool Size 15, Seven-Backend Infrastructure Snapshot

| Service      |         CPU |           Memory usage / limit |
| ------------ | ----------: | -----------------------------: |
| Backends (7) | 9.12–14.25% | 120.9–143.1 MiB / 256 MiB each |
| PostgreSQL   |      61.75% |            289.9 MiB / 880 MiB |
| Caddy        |      96.69% |          873.6 MiB / 31.26 GiB |
| Worker       |       3.34% |            81.69 MiB / 256 MiB |

## Run 1 Check Evidence

The Run 1 one-backend, pool-size-15 test produced the following k6 check results:

- `attribute 2xx`: 43,203 succeeded and 566,176 failed
- `not 429`: succeeded for all 609,380 requests
- `not 500`: 398,452 succeeded and 210,927 failed
- Overall check success: 57.49% (1,051,034 of 1,828,137 checks)

The HTTP and check failures indicate that the single backend was not capable of sustaining the target. The check data also shows a mix of status outcomes rather than failures caused only by HTTP 500 responses. The snapshot shows Caddy near 99% CPU and the backend above 100% CPU, making Caddy and the backend both plausible bottlenecks in this same-host test environment.

## Failure Evidence

The earlier seven-instance runs logged PostgreSQL error `53300` (`too many clients already`). This indicates that PostgreSQL connection capacity was exhausted. Increasing the per-instance pool size did not resolve those failures: the pool-size-15 run had a higher HTTP failure rate and longer tail latency than pool size 10.

The Run 1 result did not include PostgreSQL `53300` in the available test output, so this report should not claim that exact database error as the sole cause of its failures. Run 1 used `poolSize: 15` with one backend instance, so it consumed fewer total database connections than the seven-instance runs. The observed bottlenecks and status mix should therefore be investigated from the backend, Caddy, PostgreSQL, and application logs rather than attributed only to connection exhaustion.

## Conclusion

- None of the three configurations sustained the requested 5,000 RPS within the configured thresholds.
- The one-instance run measured 1,927.08 HTTP requests/s, approximately 42% above the seven-instance pool-size-10 result and 19% above the seven-instance pool-size-15 result.
- The one-instance HTTP failure rate was 92.91% and the median duration was 2.85 s, so its higher raw throughput did not indicate a successful or stable run. The point-in-time snapshot showed Caddy at 98.85% CPU and the backend at 123.03% CPU.
- Dropped iterations remained severe in every run: 890,626 for the one-instance run and nearly one million in the earlier seven-instance runs.
- Increasing the pool size from 10 to 15 across seven backends improved measured throughput but worsened HTTP failures and tail latency.
- Pool size should not be increased further without checking PostgreSQL `max_connections`, active connections from every backend instance and other services, and the source of each failure status.
- The same-host k6 generator and Caddy consumed substantial CPU and should be considered when interpreting throughput; the load generator reached the configured 6,000-VU maximum.
- This data is suitable for documenting the failed-load behavior, but it does not establish that one backend instance has a sustainable 1,927 RPS capacity.

## Source Files

- [rest-attribute-write.js](../scripts/rest-attribute-write.js)
- [`data-source.ts`](../../src/database/data-source.ts) — current PostgreSQL `poolSize: 15` setting
