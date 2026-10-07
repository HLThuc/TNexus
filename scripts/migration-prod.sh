#!/bin/bash

docker compose -f docker-compose.prod.yaml run --rm worker yarn migration:run:prod