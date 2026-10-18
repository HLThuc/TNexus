#!/usr/bin/env bash
#
# setup-deployer.sh
# Create a deploy user, generate a dedicated SSH key for CI/CD,
# and configure authorized_keys with security restrictions.
# Run on the VPS: sudo ./scripts/setup-deployer.sh
#
# After running:
#   - Copy the printed private key into GitHub Secret VPS_SSH_KEY
#   - Set Secret VPS_USER = deployer
#
set -euo pipefail

# ===== Config =====
DEPLOY_USER="${DEPLOY_USER:-deployer}"
DEPLOY_HOME="/home/${DEPLOY_USER}"
KEY_COMMENT="github-actions@$(hostname -s)"
KEY_PATH="/tmp/github-actions-deploy"       # temp key path, private key removed after printing
PROJECT_DIR="${PROJECT_DIR:-/opt/TNexus}"    # project directory on VPS
RESTRICT_CMD="${RESTRICT_CMD:-}"            # e.g. /opt/TNexus/deploy.sh ; empty = no restriction
# ==================

log()  { printf '\n\033[1;34m[+]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2; }

# --- Check privileges ---
if [[ $EUID -ne 0 ]]; then
  err "Must run as root: sudo bash $0"
  exit 1
fi

# --- Create user if missing ---
if id "$DEPLOY_USER" &>/dev/null; then
  warn "User '$DEPLOY_USER' already exists, skipping creation."
else
  log "Creating user '$DEPLOY_USER'..."
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi

# --- Add to docker group ---
if getent group docker >/dev/null; then
  log "Adding '$DEPLOY_USER' to docker group..."
  usermod -aG docker "$DEPLOY_USER"
else
  warn "Group 'docker' not found. Install Docker first, then re-run."
fi

# --- Prepare .ssh directory ---
log "Configuring .ssh for '$DEPLOY_USER'..."
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "${DEPLOY_HOME}/.ssh"
AUTH_KEYS="${DEPLOY_HOME}/.ssh/authorized_keys"
touch "$AUTH_KEYS"
chmod 600 "$AUTH_KEYS"
chown "$DEPLOY_USER:$DEPLOY_USER" "$AUTH_KEYS"

# --- Generate key pair if not present ---
if [[ -f "${KEY_PATH}" ]]; then
  warn "Key already exists at ${KEY_PATH}, reusing. Delete it to regenerate."
else
  log "Generating SSH key pair for CI..."
  ssh-keygen -t ed25519 -f "$KEY_PATH" -C "$KEY_COMMENT" -N "" >/dev/null
fi

PUB_KEY="$(cat "${KEY_PATH}.pub")"

# --- Append public key with security restrictions ---
RESTRICT_OPTS="no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty"
if [[ -n "$RESTRICT_CMD" ]]; then
  RESTRICT_OPTS="command=\"${RESTRICT_CMD}\",${RESTRICT_OPTS}"
  log "Applying restriction: command=${RESTRICT_CMD}"
fi

ENTRY="${RESTRICT_OPTS} ${PUB_KEY}"

if grep -qF "$PUB_KEY" "$AUTH_KEYS"; then
  warn "Public key already present in authorized_keys, skipping."
else
  log "Adding public key to authorized_keys..."
  echo "$ENTRY" >> "$AUTH_KEYS"
fi

# --- Grant project directory ownership ---
if [[ -d "$PROJECT_DIR" ]]; then
  log "Granting '$PROJECT_DIR' ownership to '$DEPLOY_USER'..."
  chown -R "$DEPLOY_USER:$DEPLOY_USER" "$PROJECT_DIR"
else
  warn "Directory '$PROJECT_DIR' does not exist. Create it and chown to '$DEPLOY_USER' later."
fi

# --- Print result ---
PRIVATE_KEY="$(cat "$KEY_PATH")"

cat <<EOF

============================================================
 DONE
============================================================
Deploy user      : ${DEPLOY_USER}
Project dir      : ${PROJECT_DIR}
Authorized keys  : ${AUTH_KEYS}
Restriction      : ${RESTRICT_CMD:-"(none, key can run any command)"}

--- GITHUB SECRETS ---
VPS_USER    = ${DEPLOY_USER}
VPS_PORT    = 22
VPS_HOST    = <your VPS IP or domain>

VPS_SSH_KEY = (paste the full private key below,
               including BEGIN and END lines)

--- PRIVATE KEY (SECRET, DO NOT SHARE) ---
${PRIVATE_KEY}
--- END PRIVATE KEY ---

After pasting into GitHub Secrets, shred the temp key on the VPS:
  sudo shred -u ${KEY_PATH} ${KEY_PATH}.pub

Verify docker group membership:
  groups ${DEPLOY_USER}
============================================================
EOF

warn "Private key still at ${KEY_PATH}. After copying to GitHub Secret, run:"
warn "  sudo shred -u ${KEY_PATH} ${KEY_PATH}.pub"
