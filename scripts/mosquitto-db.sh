#!/bin/bash
set -e

# --- Check privileges ---
if [[ $EUID -ne 0 ]]; then
  err "Must run as root: sudo bash $0"
  exit 1
fi

TARGET_UID=1883
TARGET_GID=1883

TARGET_DIR="${TARGET_DIR:-/opt/TNexus}"
dest_path_data="$TARGET_DIR/mosquitto/data"
dest_path_log="$TARGET_DIR/mosquitto/log"

mkdir -p "$dest_path_data"
mkdir -p "$dest_path_log"

# Create user only if it doesn't exist (requires root)
if ! id -u mosquitto >/dev/null 2>&1; then
    if id -u "$TARGET_UID" >/dev/null 2>&1; then
        echo "Warning: UID $TARGET_UID is already in use, skipping mosquitto user creation."
    else
        echo "Creating mosquitto user with UID $TARGET_UID..."
        useradd -u "$TARGET_UID" mosquitto
    fi
fi

# Chown using fixed UID/GID to match the container
chown -R "$TARGET_UID:$TARGET_GID" "$dest_path_data" "$dest_path_log"

