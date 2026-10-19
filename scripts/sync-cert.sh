#!/bin/bash
# Sync TLS certificate from Caddy's data dir to a Mosquitto-owned dir,
# fix permissions, then reload Mosquitto via SIGHUP if the cert changed.

set -e

# ==== Paths ====
DOMAIN_NAME="mqtt.thuchl.io.vn"
SRC_DIR="/opt/TNexus/caddy/data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/$DOMAIN_NAME"
SRC_CRT="$SRC_DIR/$DOMAIN_NAME.crt"
SRC_KEY="$SRC_DIR/$DOMAIN_NAME.key"

DST_DIR="/opt/TNexus/mosquitto/certs"
DST_CRT="$DST_DIR/$DOMAIN_NAME.crt"
DST_KEY="$DST_DIR/$DOMAIN_NAME.key"

# UID/GID of the mosquitto user inside the container
MQTT_UID=1000
MQTT_GID=1000

CONTAINER_NAME="mosquitto"
LOG_FILE="/var/log/mosquitto-cert.log"

# ==== Sanity check on source files ====
if [ ! -f "$SRC_CRT" ] || [ ! -f "$SRC_KEY" ]; then
    echo "$(date '+%F %T') [ERROR] Source cert missing: $SRC_CRT or $SRC_KEY" >> "$LOG_FILE"
    exit 1
fi

# ==== Compare hash before copying ====
NEW_HASH=$(sha256sum "$SRC_CRT" "$SRC_KEY" | sha256sum | cut -d' ' -f1)
HASH_FILE="$DST_DIR/.last-hash"
OLD_HASH=$(cat "$HASH_FILE" 2>/dev/null || true)

if [ "$NEW_HASH" = "$OLD_HASH" ]; then
    # Nothing changed, exit silently
    exit 0
fi

# ==== Copy cert files ====
mkdir -p "$DST_DIR"
cp "$SRC_CRT" "$DST_CRT"
cp "$SRC_KEY" "$DST_KEY"

# ==== Fix ownership and permissions ====
chown -R "$MQTT_UID:$MQTT_GID" "$DST_DIR"
chmod 640 "$DST_CRT" "$DST_KEY"
chmod 750 "$DST_DIR"

# ==== Persist new hash ====
echo "$NEW_HASH" > "$HASH_FILE"
chown "$MQTT_UID:$MQTT_GID" "$HASH_FILE"
chmod 640 "$HASH_FILE"

# ==== Reload Mosquitto via SIGHUP (requires Mosquitto >= 2.0) ====
if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    docker kill --signal=SIGHUP "$CONTAINER_NAME" >/dev/null
    echo "$(date '+%F %T') [OK] Cert changed, SIGHUP sent to $CONTAINER_NAME" >> "$LOG_FILE"
else
    echo "$(date '+%F %T') [WARN] Container $CONTAINER_NAME not running, skip reload" >> "$LOG_FILE"
fi
