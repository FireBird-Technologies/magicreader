#!/usr/bin/env bash
# Deploy the latest code: pull, rebuild, restart, check health.
#   CADDY=1 bash /opt/magicreader/deploy/update.sh   # with the bundled Caddy (nothing else on ports 80/443)
#   bash /opt/magicreader/deploy/update.sh           # behind an Nginx already on the Droplet
set -euo pipefail
cd "$(dirname "$0")"
ENV_FILE=../backend/.env
git -C .. pull --ff-only

if grep -qE '=<[^@>]*>$' "$ENV_FILE"; then
  echo "backend/.env still has <placeholders>:"; grep -nE '=<[^@>]*>$' "$ENV_FILE" | cut -d= -f1; exit 1
fi

profile=()
[ "${CADDY:-0}" = "1" ] && profile+=(--profile caddy)
docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml "${profile[@]}" up -d --build --remove-orphans
docker image prune -f >/dev/null

port=$(grep -E '^API_PORT=' "$ENV_FILE" | cut -d= -f2); port=${port:-8020}
echo "==> Waiting for the API on 127.0.0.1:$port"
for _ in $(seq 1 30); do curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1 && break; sleep 4; done
curl -fsS "http://127.0.0.1:$port/api/health" || { echo "API not up. Logs: cd /opt/magicreader/deploy && docker compose --env-file ../backend/.env -f docker-compose.prod.yml logs api"; exit 1; }
echo

domain=$(grep -E '^API_DOMAIN=' "$ENV_FILE" | cut -d= -f2)
echo "==> Waiting for https://$domain/api/health (needs DNS pointing here)"
for _ in $(seq 1 30); do
  if curl -fsS "https://$domain/api/health" >/dev/null 2>&1; then echo "==> Live at https://$domain"; exit 0; fi
  sleep 4
done
echo "HTTPS not up yet. Check the DNS A record for $domain, then: docker compose --env-file ../backend/.env -f docker-compose.prod.yml --profile caddy logs caddy"
exit 1
