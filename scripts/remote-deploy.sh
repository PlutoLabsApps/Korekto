#!/usr/bin/env bash

set -Eeuo pipefail

run_id=${1:?Missing deployment run ID}
app_dir=${APP_DIR:-/opt/korekto}
app_port_override=${APP_PORT:-}
compose_project=${COMPOSE_PROJECT:-}

IFS=',' read -r -a compose_files <<<"${COMPOSE_FILES:-compose.yaml,compose.prod.yaml}"
compose_args=()
for file in "${compose_files[@]}"; do
  compose_args+=(-f "$file")
done
if [ -n "$compose_project" ]; then
  compose_args+=(-p "$compose_project")
fi

archive="/tmp/korekto-$run_id.tar.gz"
env_file="/tmp/korekto-$run_id.env"
release_file="/tmp/korekto-$run_id.release"
script_file="/tmp/korekto-$run_id.deploy.sh"

trap 'rm -f "$archive" "$env_file" "$release_file" "$script_file"' EXIT

read_release_value() {
  local key=$1
  sed -n "s/^$key=//p" "$release_file" | tail -n 1
}

app_image=$(read_release_value APP_IMAGE)
ghcr_username=$(read_release_value GHCR_USERNAME)
ghcr_read_token=$(read_release_value GHCR_READ_TOKEN)
test -n "$app_image"
test -n "$ghcr_username"
test -n "$ghcr_read_token"

mkdir -p "$app_dir"
tar -xzf "$archive" -C "$app_dir"
mv "$env_file" "$app_dir/.env"
chmod 600 "$app_dir/.env"
cd "$app_dir"

upsert_env() {
  local key=$1 value=$2
  if grep -q "^$key=" .env; then
    sed -i "s|^$key=.*$|$key=$value|" .env
  else
    printf '%s=%s\n' "$key" "$value" >>.env
  fi
}

upsert_env APP_IMAGE "$app_image"
if [ -n "$app_port_override" ]; then
  upsert_env APP_PORT "$app_port_override"
fi

printf '%s' "$ghcr_read_token" | docker login ghcr.io --username "$ghcr_username" --password-stdin
docker compose "${compose_args[@]}" pull app
docker compose "${compose_args[@]}" up -d --remove-orphans
docker compose "${compose_args[@]}" ps

app_port=$(sed -n 's/^APP_PORT=//p' .env | tail -n 1)
app_port=${app_port:-3000}
for ((attempt = 1; attempt <= 30; attempt++)); do
  if curl -fsS --max-time 10 "http://127.0.0.1:$app_port/api/health" | grep -q '"status":"ok"'; then
    exit 0
  fi
  sleep 5
done

docker compose "${compose_args[@]}" logs --tail=100 app db
exit 1
