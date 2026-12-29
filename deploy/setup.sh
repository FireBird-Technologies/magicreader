#!/usr/bin/env bash
# One time setup for a fresh Ubuntu 24.04 Droplet. Run as root:
#   git clone -b master git@github.com:FireBird-Technologies/magicreader.git /opt/magicreader
#   bash /opt/magicreader/deploy/setup.sh
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

echo "==> Firewall: SSH, HTTP, HTTPS"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> Swap (helps the build on small Droplets)"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if [ ! -f ../backend/.env ]; then
  cp env.prod.example ../backend/.env
  chmod 600 ../backend/.env
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" ../backend/.env
  echo
  echo "Created backend/.env (JWT_SECRET already generated)."
  echo "Fill in every <...> value:  nano /opt/magicreader/backend/.env"
  echo "Then run:                   CADDY=1 bash /opt/magicreader/deploy/update.sh"
  exit 0
fi
echo "backend/.env exists. Run: CADDY=1 bash /opt/magicreader/deploy/update.sh"
