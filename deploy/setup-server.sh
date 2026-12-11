#!/usr/bin/env bash
# Run once on a fresh Ubuntu 24.04 server, as root, from the goodskart folder:  bash deploy/setup-server.sh
# Installs Docker, opens the firewall for web traffic, adds a daily database backup, and starts GoodsKart.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
if command -v ufw >/dev/null; then
  ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
fi
# 2 GB swap so the one-time build does not run out of memory on a small server.
if ! swapon --show | grep -q swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

[ -f .env ] || { cp .env.example .env; sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env; echo "Created deploy/.env: check DOMAIN in it."; }
if [ ! -f api.env ]; then
  cp api.env.example api.env
  sed -i "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$(openssl rand -hex 32)/; s/^OTP_SECRET=.*/OTP_SECRET=$(openssl rand -hex 32)/" api.env
  echo "Created deploy/api.env: fill in ADMIN_EMAIL, ADMIN_PASSWORD, MSG91 and Razorpay keys, then run this script again."
  exit 0
fi

docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
echo "Waiting for the API to start..."; sleep 20
docker compose -f docker-compose.prod.yml exec -T api npm run db:seed

# Daily database backup at 02:30, last 14 kept in /root/goodskart-backups.
mkdir -p /root/goodskart-backups
cat > /etc/cron.d/goodskart-backup <<CRON
30 2 * * * root docker compose -f $(pwd)/docker-compose.prod.yml exec -T db pg_dump -U goodskart goodskart | gzip > /root/goodskart-backups/db-\$(date +\%F).sql.gz && find /root/goodskart-backups -name 'db-*.sql.gz' -mtime +14 -delete
CRON

. ./.env
echo "Done. Website https://$DOMAIN  Admin https://admin.$DOMAIN/admin  API https://api.$DOMAIN/api/v1"
