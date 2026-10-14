#!/bin/bash

set -e

# Load env
if [ -f .env ]; then
  export $(grep -v '^#' .env | grep -v '^$' | xargs)
fi

REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_PASSWORD="${REDIS_PASSWORD}"

if [ -z "$REDIS_PASSWORD" ]; then
  echo "REDIS_PASSWORD not set"
  exit 1
fi

echo "Flushing Redis on port $REDIS_PORT..."

docker compose exec -T redis redis-cli -p "$REDIS_PORT" -a "$REDIS_PASSWORD" --no-auth-warning FLUSHALL

echo "Redis flushed."