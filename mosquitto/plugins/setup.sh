#!/bin/bash

set -e

apt-get update --allow-releaseinfo-change
apt-get install -y ca-certificates
mkdir -p build

if [ "$REBUILD" = "true" ]; then
  echo "REBUILD is true, proceed to build the code..."
  apt-get install -y cmake build-essential pkg-config libmosquitto-dev libcurl4-openssl-dev
  cd build && cmake .. && make
else
  apt-get install -y libcurl4
  cp disconnect_plugin.so build/
  echo "REBUILD is not true, skip build."
fi

rm -rf /var/lib/apt/lists/*
