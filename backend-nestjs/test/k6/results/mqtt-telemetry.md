# MQTT Telemetry — Sustained Load Results

## Test configuration

- **Test:** [`mqtt-telemetry.js`](../scripts/mqtt-telemetry.js)
- **Hardware:** AMD Ryzen 7 5700X, 32 GiB RAM
- **Deployment:** Mosquitto, API, worker, database, and k6 load generator ran on the same machine
- **Devices:** 2,000 persistent MQTT connections
- **Target rate:** 3,000 messages/second
- **Duration:** 10 minutes per run
- **Payload:** Two telemetry fields (`temp`, `humidity`)
- **QoS:** 1; publish duration measures time to receive PUBACK
- **Connect ramp:** 60 seconds
- **Database records per message:** Run 1 sent 3 records; Run 2 sent 2 records

## Infrastructure snapshot

Container resource measurements captured during the run:

| Container       |     CPU |  Memory usage / limit |
| --------------- | ------: | --------------------: |
| Caddy           |   0.00% | 13.05 MiB / 31.26 GiB |
| Redis telemetry |   3.76% |    6.16 MiB / 256 MiB |
| Redis           |  14.58% |   8.824 MiB / 256 MiB |
| PostgreSQL      |  10.17% | 177.2 MiB / 384 MiB |
| Mosquitto       |   9.71% |  13.61 MiB / 128 MiB |
| Autoheal        |   0.00% |    664 KiB / 32 MiB |
| Worker          |  37.17% | 126.5 MiB / 256 MiB |
| Backend         |  40.52% | 97.88 MiB / 256 MiB |
| Frontend        |   0.00% | 12.88 MiB / 256 MiB |

## Results

| Run | Records/message | Target rate | Messages sent | Actual rate | Publish failures | Checks passed | Dropped iterations | PUBACK < 100 ms | p95 publish latency | p99 publish latency | Maximum latency |
| --- | --------------: | ----------: | ------------: | ----------: | ---------------: | ------------: | -----------------: | --------------: | ------------------: | ------------------: | --------------: |
| 1   |               3 |       3,000/s |     1,795,873 | 2,719.93/s |                0 | 99.99% (1,795,853 / 1,795,873) | 0 | 99.9989% (20 over 100 ms) | 3 ms | 20 ms | 118 ms |
| 2   |               2 |       3,000/s |     1,795,964 | 2,720.06/s |                0 | 100.00% (1,795,964 / 1,795,964) | 0 | 100.00% | 2 ms | 21 ms | 98 ms |

| Run | Average latency | Median | p90 | p99.9 | Completed iterations | Run time |
| --- | --------------: | -----: | --: | ----: | -------------------: | --------: |
| 1   | 1.34 ms | 1 ms | 2 ms | 46 ms | 2,000 | 11m00.3s |
| 2   | 1.29 ms | 1 ms | 2 ms | 50 ms | 2,000 | 11m00.3s |

Both runs passed the configured thresholds: publish success above 99%, publish failures below 1, no more than 99 dropped iterations, and p95 publish duration below 100 ms. The first run had 20 PUBACK checks over 100 ms; the second had none. Both runs reported zero MQTT publish failures and zero dropped iterations.

## Persisted telemetry

After Run 2, the test database contained **3,581,904 telemetry records**. The telemetry table was truncated before each run, so this count corresponds to Run 2 only:

```sql
select count(*) from telemetry;
```

Run 2 sent 1,795,964 MQTT messages with 2 telemetry records in each message, for **3,591,928 records published**. The database count was **10,024 records lower**. The cause of this gap has not been verified. Deduplication or ignored records are possibilities, but an unidentified processing error cannot be ruled out. k6 reported zero MQTT publish failures; that does not establish that every published record was persisted.

## Summary

Across two 10-minute runs with 2,000 persistent device connections, the test sent approximately 2,720 messages/second against a 3,000 messages/second target. Run 1 published 3 telemetry records per message; Run 2 published 2. Both runs had zero dropped iterations and zero MQTT publish failures, with p95 PUBACK latency of 2–3 ms. Run 1 recorded 20 PUBACK checks above 100 ms, while Run 2 recorded none. Because the load generator and services shared the same host, these are local-machine results, not an isolated estimate of broker or platform capacity.
