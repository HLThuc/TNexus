# REST Attribute Write — Sustained Load Results

## Test configuration

- **Hardware:** AMD Ryzen 7 5700X, 32 GiB RAM
- **Deployment:** API, worker, database, and k6 load generator ran on the same machine
- **Load:** 700 target requests/second
- **Duration:** 5 minutes and 10 minutes
- **Devices:** 2,000
- **Payload:** 3 attribute records per request
- **Scope:** `SHARED`
- **Rate limiting:** Disabled

## Infrastructure snapshot

Container resource measurements captured during the run:

| Container       |     CPU |  Memory usage / limit |
| --------------- | ------: | --------------------: |
| Worker          |   8.07% |   84.05 MiB / 256 MiB |
| Backend         | 113.22% |   113.4 MiB / 512 MiB |
| Frontend        |   0.00% |   12.86 MiB / 256 MiB |
| Caddy           |  27.34% | 62.92 MiB / 31.26 GiB |
| Redis           |  16.30% |   7.652 MiB / 256 MiB |
| Redis telemetry |   0.43% |   4.992 MiB / 256 MiB |
| Mosquitto       |   0.89% |   3.516 MiB / 128 MiB |
| PostgreSQL      |  44.02% |   50.87 MiB / 384 MiB |
| Autoheal        |   3.15% |      636 KiB / 32 MiB |

## Results

| Duration   | Target RPS | Actual HTTP RPS | HTTP requests | HTTP failures |                   Checks passed | Dropped iterations |
| ---------- | ---------: | --------------: | ------------: | ------------: | ------------------------------: | -----------------: |
| 5 minutes  |        700 |          699.56 |       209,909 |         0.00% |     100.00% (629,724 / 629,724) |                 93 |
| 10 minutes |        700 |          699.70 |       419,858 |         0.00% | 100.00% (1,259,571 / 1,259,571) |                143 |

### Latency

| Duration   |  Average |  Median |      p90 |      p95 |       p99 |     p99.9 |   Maximum |
| ---------- | -------: | ------: | -------: | -------: | --------: | --------: | --------: |
| 5 minutes  | 10.75 ms | 4.74 ms | 10.86 ms | 17.07 ms | 234.82 ms | 543.28 ms | 941.34 ms |
| 10 minutes |  8.50 ms | 4.35 ms |  8.81 ms | 14.10 ms |  34.29 ms | 531.20 ms |    1.26 s |

### Check results

Both runs had zero failed checks for:

- Attribute request returned 2xx
- Response was not 429
- Response was not a 5xx error

## Summary

At a target of 700 RPS with three attribute records per request, both the 5-minute and 10-minute runs sustained approximately the target throughput with no HTTP failures and all checks passing. Because the load generator and services ran on the same host, the measurements should be treated as a local-machine result rather than an isolated estimate of backend capacity.
