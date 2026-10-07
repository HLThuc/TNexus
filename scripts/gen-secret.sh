#!/bin/bash

set -e

# Check openssl
if ! command -v openssl &> /dev/null; then
  echo "openssl not found. Please install it first."
  exit 1
fi

echo "JWT_ACCESS_SECRET=$(openssl rand -hex 64)"
echo "JWT_REFRESH_SECRET=$(openssl rand -hex 64)"