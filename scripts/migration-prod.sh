#!/bin/bash

docker compose -f docker-compose.prod.yml run --rm worker yarn migration:run:prod