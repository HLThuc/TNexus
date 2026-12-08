# TNexus Project

## App/System versions

| name       | description    | version   |
| ---------- | -------------- | --------- |
| mosquitto  | mqtt broker    | 2.0.18    |
| node       | backend        | 22.23.3   |
| redis      | cache, pub/sub | 7.4.7     |
| postgreSQL | database       | 16.15     |
| docker     |                | 29.9.1    |
| ubuntu     | host OS        | 24.04 LTS |

## Docker Images

| service   | image                                            |
| --------- | ------------------------------------------------ |
| backend   | node:22-alpine                                   |
| worker    | node:22-alpine                                   |
| caddy     | caddy:2-alpine                                   |
| mosquitto | iegomez/mosquitto-go-auth:3.0.0-mosquitto_2.0.18 |
| redis     | redis/redis-stack-server:7.4.0-v8                |
| postgres  | timescale/timescaledb:2.30.1-pg16                |

## How to deploy

- Clone this repository to the host:

```bash
  git clone https://github.com/HLThuc/TNexus.git
```

- In the host terminal, run the following script to create the necessary files for running:

```bash
  bash scripts/sync-config.sh
```

- Generate JWT_ACCESS_SECRET and JWT_REFRESH_SECRET for the `/opt/TNexus/backend-nestjs/.env` file:

```bash
  bash scripts/gen-secret.sh
```

- Edit the environment variables in `/opt/TNexus/.env` and `/opt/TNexus/backend-nestjs/.env`.
- Run the following script to set up the deployer user for GitHub Actions (CI/CD):

```bash
  bash scripts/deploy.sh
```

- After it runs successfully, some necessary variables will be printed in the terminal. Create these variables in `Repository secrets`:
  - Go to the GitHub repository -> Settings -> Secrets and variables -> New repository secret, and add these variables.
- Go to GitHub user -> Settings -> Personal access tokens -> Tokens (classic) -> Generate new token -> Generate new token (classic) -> Use this token to create a variable with the key name `GHCR_PAT` in `Repository secrets`.

- Create a commit and push to trigger GitHub Actions.
- After GitHub Actions finishes, return to the host terminal and run:

```bash
  crontab -e
```

- Then add `0 * * * * /opt/TNexus/scripts/sync-cert.sh` to the cron configuration.

- Update the Mosquitto certificate:

```bash
  sudo bash /opt/TNexus/scripts/sync-cert.sh
```

# Test

- unit test

```bash
npx jest user.service.spec.ts --forceExit
npx jest device.service.spec.ts
npx jest auth.service.spec.ts --forceExit
npx jest attribute.service.spec.ts --forceExit
npx jest telemetry.service.spec.ts --forceExit
npx jest telemetry-batch.service.spec.ts --forceExit
npx jest device-latest-metric-cache.service.spec.ts --forceExit
npx jest mqtt.service.spec.ts --forceExit
npx jest rpc.service.spec.ts --forceExit
npx jest redis.service.spec.ts --forceExit
npx jest event.service.spec.ts --forceExit
npx jest rule.service.spec.ts --forceExit
npx jest rule.shared.service.spec.ts --forceExit
npx jest dashboard.service.spec.ts --forceExit
npx jest email.service.spec.ts
npx jest common.util.spec.ts
npx jest distributed-lock.util.spec.ts
npx jest mqtt.worker.service.spec.ts --forceExit
npx jest clean-database.cron.spec.ts --forceExit
npx jest flush-telemetry.cron.spec.ts --forceExit
npx jest websocket.service.spec.ts --forceExit
npx jest rule-queue.service.spec.ts --forceExit
npx jest rule-queue.shared.service.spec.ts --forceExit
npx jest rule-queue.worker.spec.ts --forceExit
npx jest is-safe-object.decorator.spec.ts
npx jest common.decorator.spec.ts
npx jest is-future.decorator.spec.ts
npx jest is-timezone.decorator.spec.ts
npx jest attribute.dto.spec.ts
npx jest dashboard.dto.spec.ts
npx jest device.dto.spec.ts
npx jest event.dto.spec.ts
npx jest rpc.dto.spec.ts
npx jest rule.dto.spec.ts
npx jest telemetry.dto.spec.ts
npx jest user.dto.spec.ts
```

- **Stress test with k6**: [View README →](backend-nestjs/test/k6/README.md)

## TODO

- check redis search performance
- refactor const like rediskey, redis channel, ...
