#!/usr/bin/env bash
# After uploading new code: rebuild and restart (database changes are applied on start).
set -euo pipefail
cd "$(dirname "$0")"
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
docker image prune -f
