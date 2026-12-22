<!-- source: .github/workflows/deploy.yml | docker-compose.prod.yml | caddy/Caddyfile | scripts/*.sh | Dockerfiles | README.md | last-verified: 642f8dd -->

# Operations

## Deployment

Production deploys run from GitHub Actions after a push to `main` or manual `workflow_dispatch`.

1. Provision an Ubuntu host with Docker Engine and Docker Compose.
2. Clone the repository and run `bash scripts/sync-config.sh` as root to copy production configuration and create `.env` files from examples.
3. Edit `/opt/TNexus/.env`, `/opt/TNexus/backend-nestjs/.env`, and `/opt/TNexus/frontend-vuejs/.env`. Do not commit real secrets.
4. Generate JWT values with `bash scripts/gen-secret.sh`, or provide equivalent values directly in `backend-nestjs/.env`.
5. Run `bash scripts/deploy.sh` on the host to create/configure the restricted deployment SSH user and print GitHub secrets.
6. Configure GitHub Actions secrets and push to `main` to trigger test, build, and deploy jobs.

The GitHub Actions workflow performs unit tests, builds backend, frontend, and Mosquitto images, pushes them to GHCR, copies production configuration to `/opt/TNexus/`, pulls images, recreates containers, runs the production migration, and prints Compose status.

## Docker Services

| Service   | Production image                              | Exposed/internal role                                  |
| --------- | --------------------------------------------- | ------------------------------------------------------ |
| backend   | `ghcr.io/hlthuc/tnexus/backend-nestjs:latest` | NestJS REST API on internal port `3456`                |
| worker    | `ghcr.io/hlthuc/tnexus/backend-nestjs:latest` | health/queue/MQTT/WebSocket on ports `3000` and `3001` |
| frontend  | `ghcr.io/hlthuc/tnexus/frontend-vuejs:latest` | Nginx static frontend on internal port `80`            |
| postgres  | `timescale/timescaledb:2.30.1-pg16`           | TimescaleDB/PostgreSQL 16                              |
| redis     | `redis:8.2.13-alpine`                         | cache and pub/sub                                      |
| mosquitto | `ghcr.io/hlthuc/tnexus/mosquitto:latest`      | MQTT broker                                            |
| caddy     | `caddy:2-alpine`                              | HTTPS reverse proxy and ACME TLS                       |
| autoheal  | `willfarrell/autoheal`                        | restart unhealthy containers                           |

Compose mounts the production Caddyfile, Redis configuration, Mosquitto configuration/certificates/data, and persistent database/Redis/Caddy volumes. Containers use the `tnexus-network` bridge network and `unless-stopped` restart policy.

## Caddy Routing

| Host                     | Destination                | Purpose                 |
| ------------------------ | -------------------------- | ----------------------- |
| `tnexus.thuchl.io.vn`    | `frontend:80`              | web application         |
| `api.thuchl.io.vn/api/*` | `backend:3456`             | REST API                |
| `ws.thuchl.io.vn`        | `worker:3001`              | WebSocket `/ws/v1`      |
| `mqtt.thuchl.io.vn:8883` | Mosquitto TLS TCP listener | MQTT TLS                |
| `mqtt.thuchl.io.vn:9443` | `mosquitto:9001`           | MQTT over WebSocket TLS |

Caddy obtains TLS certificates automatically. The hourly `sync-cert.sh` cron copies renewed Caddy certificates into the Mosquitto certificate directory and sends Mosquitto `SIGHUP` only when certificates change.

```bash
sudo bash /opt/TNexus/scripts/sync-cert.sh
crontab -e
# 0 * * * * /opt/TNexus/scripts/sync-cert.sh
```

## GitHub Actions

| Secret        | Used by                             |
| ------------- | ----------------------------------- |
| `VPS_HOST`    | SCP and SSH actions                 |
| `VPS_PORT`    | SCP and SSH actions                 |
| `VPS_USER`    | SSH login                           |
| `VPS_SSH_KEY` | SSH private key                     |
| `GHCR_PAT`    | pull private GHCR images on the VPS |

`GITHUB_TOKEN` is used for the workflow's GHCR build and push authentication. The workflow is limited to `main` pushes and manual dispatches.

## Environment Variables

Edit production values on the host under `/opt/TNexus`. `scripts/sync-config.sh` creates these files from the repository examples when they do not exist.

| File                              | Variable                          | Purpose                                                | Required           |
| --------------------------------- | --------------------------------- | ------------------------------------------------------ | ------------------ |
| `/opt/TNexus/.env`                | `BACKEND_PORT`                    | host override for backend port mapping                 | no                 |
| `/opt/TNexus/.env`                | `BACKEND_URL`                     | no current backend consumer found                      | no                 |
| `/opt/TNexus/.env`                | `BACKEND_REPLICAS`                | Compose backend replica count                           | no                 |
| `/opt/TNexus/.env`                | `WEBSOCKET_PORT`                  | host override for WebSocket port mapping               | no                 |
| `/opt/TNexus/.env`                | `FRONTEND_PORT`                   | host override for frontend port mapping                | no                 |
| `/opt/TNexus/.env`                | `FRONTEND_URL`                    | no current backend consumer found                      | no                 |
| `/opt/TNexus/.env`                | `DB_PORT`                         | host PostgreSQL port mapping                           | no                 |
| `/opt/TNexus/.env`                | `DB_NAME`                         | PostgreSQL database name                               | yes                |
| `/opt/TNexus/.env`                | `DB_USER`                         | PostgreSQL username                                    | yes                |
| `/opt/TNexus/.env`                | `DB_PASSWORD`                     | PostgreSQL password                                    | yes                |
| `/opt/TNexus/.env`                | `REDIS_PORT`                      | host Redis port mapping                                | no                 |
| `/opt/TNexus/.env`                | `REDIS_TELEMETRY_PORT`            | host telemetry Redis port mapping                      | no                 |
| `/opt/TNexus/.env`                | `REDIS_PASSWORD`                  | Redis authentication password                          | yes                |
| `/opt/TNexus/.env`                | `MQTT_TCP_PORT`                   | host MQTT TCP port mapping                             | no                 |
| `/opt/TNexus/.env`                | `MQTT_OVER_WS_PORT`               | host MQTT WebSocket port mapping                       | no                 |
| `/opt/TNexus/.env`                | `REBUILD_MOSQUITTO_PLUGIN`        | rebuild custom Mosquitto plugin during Docker build    | no                 |
| `/opt/TNexus/.env`                | `MQTT_BACKEND_USERNAME`           | Mosquitto backend administrator username               | yes                |
| `/opt/TNexus/.env`                | `MQTT_BACKEND_PASSWORD`           | Mosquitto backend administrator password               | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `ENVIRONMENT`                     | application environment                                | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `DB_HOST`                         | PostgreSQL Compose service host                        | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `DATASOURCE_POOL_SIZE`            | TypeORM PostgreSQL connection-pool size                | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `REDIS_HOST`                      | Redis Compose service host                             | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `JWT_ACCESS_SECRET`               | JWT access-token signing secret                        | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `JWT_ACCESS_EXPIRES_IN`           | access-token lifetime in seconds                       | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `JWT_REFRESH_SECRET`              | JWT refresh-token signing secret                       | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `JWT_REFRESH_EXPIRES_IN`          | refresh-token lifetime in seconds                      | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `SUPERADMIN_EMAIL`                | initial super-admin email                              | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `SUPERADMIN_PASSWORD`             | initial super-admin password                           | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `FRONTEND_URL`                    | frontend URL used by backend links                     | yes                |
| `/opt/TNexus/backend-nestjs/.env` | `RESISTER_OTP_TTL`                | registration OTP lifetime; optional/defaulted in code  | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `EMAIL_TOKEN_RESET_PASSWORD_TTL`  | reset-email token lifetime; optional/defaulted in code | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `SADMIN_TOKEN_RESET_PASSWORD_TTL` | super-admin token lifetime; optional/defaulted in code | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `RESEND_API_KEY`                  | Resend email API credential                            | service-dependent  |
| `/opt/TNexus/backend-nestjs/.env` | `ENABLE_SEND_EMAIL`               | enable or disable outbound email delivery              | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `EMAIL_FROM_TEXT`                 | sender display text                                    | service-dependent  |
| `/opt/TNexus/backend-nestjs/.env` | `TELEMETRY_FLUSH_INTERVAL_SEC`    | telemetry batch flush interval                         | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `TELEMETRY_BATCH_SIZE`            | telemetry batch size                                   | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `TELEMETRY_FLUSH_RETRY_TIME`      | telemetry batch retry count                            | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `DV_LATEST_METRIC_CACHE_TIMEOUT`  | latest-metric cache timeout                            | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `NORMAL_USER_MAX_DEVICE`          | normal-user device limit                               | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `RPC_PERSISTENT_MAX_QUEUED`       | persistent RPC queue limit                             | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `MAX_RULE_PER_USER`               | rule limit per user                                    | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `MAX_DASHBOARD_PER_USER`          | dashboard limit per user                               | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `MAX_WEBSOCKET_CLIENT`            | WebSocket client limit                                 | no                 |
| `/opt/TNexus/backend-nestjs/.env` | `ENABLE_RATELIMIT`                | enable or disable API rate limiting                    | no                 |
| `/opt/TNexus/frontend-vuejs/.env` | `VITE_API_BASE_URL`               | frontend REST API base URL                             | yes for deployment |
| `/opt/TNexus/frontend-vuejs/.env` | `VITE_WS_URL`                     | frontend WebSocket URL                                 | yes for deployment |

## Resolved Deployment Details

- The frontend build uses Vite defaults for production URLs unless `VITE_API_BASE_URL` and `VITE_WS_URL` are passed into the build. The current defaults point to `https://api.thuchl.io.vn/api/v1` and `wss://ws.thuchl.io.vn/ws/v1`.
- Production migrations and deployment use `docker-compose.prod.yml`.
- The production host reports Docker version `29.7.2`.

## Versions and Tools

| Component              | Version/base                        |
| ---------------------- | ----------------------------------- |
| Ubuntu host            | 24.04 LTS                           |
| Docker                 | 29.7.2                              |
| Node.js                | 22                                  |
| Backend Docker base    | `node:22-alpine`                    |
| Frontend build base    | `node:22-alpine`                    |
| Frontend runtime base  | `nginx:alpine`                      |
| Mosquitto base         | `eclipse-mosquitto:2.1.4-alpine`    |
| PostgreSQL/TimescaleDB | `timescale/timescaledb:2.30.1-pg16` |
| Redis                  | `redis:8.2.13-alpine`               |
| Caddy                  | `caddy:2-alpine`                    |
| Package manager        | Yarn                                |
| Frontend framework     | Vue 3.5 / Vite 8                    |
| Backend framework      | NestJS 11                           |
