#!/usr/bin/env bash
#
# sync-config.sh
# Syncs production config files from repo to the VPS target directory.
# Creates the directory tree if missing, copies config files, and creates .env from .env.example only if absent.
#
# Usage (on VPS): sudo ./scripts/sync-config.sh
#
set -euo pipefail

# ===== Config =====
TARGET_DIR="${TARGET_DIR:-/opt/TNexus}"
DEPLOY_USER="${DEPLOY_USER:-deployer}"

# List of config files to copy (relative to repo root)
CONFIG_FILES=(
  "docker-compose.prod.yml"
  "caddy/Caddyfile"
  "mosquitto/configs/prod/mosquitto.conf"
  "redis/redis.conf"
  "scripts/sync-cert.sh"
)
# ==================

log()  { printf '\n\033[1;34m[+]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2; }

# --- Check privileges ---
if [[ $EUID -ne 0 ]]; then
  err "Must run as root: sudo bash $0"
  exit 1
fi

# --- Ensure target directory exists ---
if [[ ! -d "$TARGET_DIR" ]]; then
  log "Creating target directory: $TARGET_DIR"
  mkdir -p "$TARGET_DIR"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$TARGET_DIR"
fi

# --- Copy each config file, creating parent dirs as needed ---
for rel_path in "${CONFIG_FILES[@]}"; do
  if [[ ! -f "$rel_path" ]]; then
    warn "Source file '$rel_path' not found in repo, skipping."
    continue
  fi

  dest_path="$TARGET_DIR/$rel_path"
  dest_dir="$(dirname "$dest_path")"

  if [[ ! -d "$dest_dir" ]]; then
    log "Creating directory: $dest_dir"
    mkdir -p "$dest_dir"
    chown "$DEPLOY_USER:$DEPLOY_USER" "$dest_dir"
  fi

  log "Copying $rel_path -> $dest_path"
  cp "$rel_path" "$dest_path"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$dest_path"
  chmod 644 "$dest_path"
done

# --- Copy .env.example to .env (only if .env does not exist) ---
if [[ -f ".env.example" ]]; then
  if [[ ! -f "$TARGET_DIR/.env" ]]; then
    log "Creating .env from .env.example (first time setup)..."
    cp .env.example "$TARGET_DIR/.env"
    chown "$DEPLOY_USER:$DEPLOY_USER" "$TARGET_DIR/.env"
    chmod 600 "$TARGET_DIR/.env"
    warn "Don't forget to edit $TARGET_DIR/.env with real production secrets!"
  else
    warn ".env already exists in $TARGET_DIR, skipping to avoid overwriting secrets."
  fi
else
  warn ".env.example not found, skipping .env creation."
fi

# --- Copy backend-nestjs/.env.example to backend-nestjs/.env (only if .env does not exist) ---
if [[ -f "backend-nestjs/.env.example" ]]; then
  if [[ ! -f "$TARGET_DIR/backend-nestjs/.env" ]]; then
    mkdir -p $TARGET_DIR/backend-nestjs
    log "Creating backend-nestjs/.env from backend-nestjs/.env.example (first time setup)..."
    cp backend-nestjs/.env.example "$TARGET_DIR/backend-nestjs/.env"
    chown "$DEPLOY_USER:$DEPLOY_USER" "$TARGET_DIR/backend-nestjs/.env"
    chmod 600 "$TARGET_DIR/backend-nestjs/.env"
    warn "Don't forget to edit $TARGET_DIR/backend-nestjs/.env with real production secrets!"
  else
    warn "backend-nestjs/.env already exists in $TARGET_DIR, skipping to avoid overwriting secrets."
  fi
else
  warn "backend-nestjs/.env.example not found, skipping backend-nestjs/.env creation."
fi

# --- Copy frontend-vuejs/.env.example to frontend-vuejs/.env (only if .env does not exist) ---
if [[ -f "frontend-vuejs/.env.example" ]]; then
  if [[ ! -f "$TARGET_DIR/frontend-vuejs/.env" ]]; then
    mkdir -p $TARGET_DIR/frontend-vuejs
    log "Creating frontend-vuejs/.env from frontend-vuejs/.env.example (first time setup)..."
    cp frontend-vuejs/.env.example "$TARGET_DIR/frontend-vuejs/.env"
    chown "$DEPLOY_USER:$DEPLOY_USER" "$TARGET_DIR/frontend-vuejs/.env"
    chmod 600 "$TARGET_DIR/frontend-vuejs/.env"
    warn "Don't forget to edit $TARGET_DIR/frontend-vuejs/.env with real production secrets!"
  else
    warn "frontend-vuejs/.env already exists in $TARGET_DIR, skipping to avoid overwriting secrets."
  fi
else
  warn "frontend-vuejs/.env.example not found, skipping frontend-vuejs/.env creation."
fi

log "Sync completed successfully."

log "Start to create mosquitto folders and asign permission"

bash scripts/mosquitto-db.sh

log "complete"
