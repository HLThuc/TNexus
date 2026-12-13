#!/bin/bash
sudo tee /opt/TNexus/deploy.sh >/dev/null <<'EOS'
#!/usr/bin/env bash
set -euo pipefail

cd /opt/TNexus

set -a
source .env
set +a

if [[ -n "${GHCR_PAT:-}" ]]; then
  printf '%s' "${GHCR_PAT}" | docker login ghcr.io -u "${GHCR_USERNAME:-hlthuc}" --password-stdin
fi

# Pull custom and official images, then recreate containers whose configuration or image changed.
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d

# Wait for PostgreSQL before running migrations.
echo "Waiting for PostgreSQL to be ready..."
postgres_ready=false
for i in {1..30}; do
  if docker compose -f docker-compose.prod.yml exec -T postgres \
    psql -h localhost -U "${DB_USER}" -d "${DB_NAME}" -c '\q' >/dev/null 2>&1; then
    echo "PostgreSQL is fully ready!"
    postgres_ready=true
    break
  fi
  echo "Waiting for PostgreSQL... ($i/30)"
  sleep 2
done

if [[ "${postgres_ready}" != "true" ]]; then
  echo "PostgreSQL did not become ready within 60 seconds." >&2
  exit 1
fi

# Run database migrations after PostgreSQL is ready.
docker compose -f docker-compose.prod.yml run --rm worker \
  sh -c 'yarn migration:run:prod && yarn seed:superadmin:prod'

# Remove unused images and show final Compose status.
docker image prune -f
docker compose -f docker-compose.prod.yml ps
EOS
sudo chmod 750 /opt/TNexus/deploy.sh
sudo chown deployer:deployer /opt/TNexus/deploy.sh

sudo RESTRICT_CMD=/opt/TNexus/deploy.sh bash scripts/setup-deployer.sh
