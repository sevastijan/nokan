#!/usr/bin/env bash
# Nokan deploy, run by Jenkins over SSH on the target host from the directory that
# holds the checked-out app (/opt/nokan/app):
#
#   ssh host 'cd /opt/nokan/app && bash -s -- build'   < ci/deploy.sh
#   ssh host 'cd /opt/nokan/app && bash -s -- release' < ci/deploy.sh
#
#   build    tags the current image as :prev and builds the app and migration images.
#            The running container keeps serving for the whole build.
#   release  applies database migrations, swaps the container and waits until the app
#            answers HTTP. If it never does, the previous container is put back and the
#            script exits 1.
#
# Secrets never leave the server: the app reads its environment from ENV_FILE
# (root-only, includes DATABASE_URL), so docker commands that read it run with sudo.
#
# Exit codes: 0 ok, 1 new version unhealthy (rolled back), 2 bad usage or missing env file.
set -euo pipefail

IMAGE="${IMAGE:-nokan-taskboard}"
MIGRATE_IMAGE="${MIGRATE_IMAGE:-nokan-migrate}"
CONTAINER="${CONTAINER:-nokan-taskboard}"
ENV_FILE="${ENV_FILE:-/root/nokan-app.env}"
NETWORK="${NETWORK:-traefik-network}"
VOLUME="${VOLUME:-nokan-storage}"
HOST_RULE="${HOST_RULE:-Host(\`nokan.nkdlab.space\`)}"
HEALTH_RETRIES="${HEALTH_RETRIES:-40}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-3}"

DOCKER=(sudo docker)

main() {
  local phase="${1:-}"
  case "$phase" in
    build) build ;;
    release) release ;;
    *) echo "usage: deploy.sh <build|release>" >&2; return 2 ;;
  esac
}

build() {
  # NEXT_PUBLIC_* values are inlined into the browser bundle, so they are build args;
  # only these public keys are read from the env file, never the secrets.
  local public_build_args=() name value
  for name in NEXT_PUBLIC_APP_URL NEXT_PUBLIC_GOOGLE_CLIENT_ID NEXT_PUBLIC_VAPID_PUBLIC_KEY; do
    value="$(sudo grep -m1 "^${name}=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)"
    if [ -n "$value" ]; then public_build_args+=(--build-arg "${name}=${value}"); fi
  done
  "${DOCKER[@]}" network create "$NETWORK" >/dev/null 2>&1 || true
  if "${DOCKER[@]}" image inspect "$IMAGE:latest" >/dev/null 2>&1; then
    "${DOCKER[@]}" tag "$IMAGE:latest" "$IMAGE:prev"
  fi
  echo "=== Building $IMAGE ==="
  "${DOCKER[@]}" build "${public_build_args[@]}" -t "$IMAGE:latest" .
  echo "=== Building $MIGRATE_IMAGE ==="
  "${DOCKER[@]}" build --target migrate -t "$MIGRATE_IMAGE:latest" .
}

release() {
  if ! sudo test -s "$ENV_FILE"; then
    echo "error: $ENV_FILE missing or empty, refusing to deploy" >&2
    return 2
  fi

  echo "=== Applying database migrations ==="
  "${DOCKER[@]}" run --rm --network "$NETWORK" --env-file "$ENV_FILE" "$MIGRATE_IMAGE:latest"

  echo "=== Swapping $CONTAINER ==="
  "${DOCKER[@]}" rm -f "$CONTAINER-prev" >/dev/null 2>&1 || true
  if "${DOCKER[@]}" container inspect "$CONTAINER" >/dev/null 2>&1; then
    "${DOCKER[@]}" stop "$CONTAINER" >/dev/null
    "${DOCKER[@]}" rename "$CONTAINER" "$CONTAINER-prev"
  fi
  start_container "$IMAGE:latest"

  if wait_http; then
    "${DOCKER[@]}" rm -f "$CONTAINER-prev" >/dev/null 2>&1 || true
    "${DOCKER[@]}" image prune -f >/dev/null 2>&1 || true
    echo "=== $CONTAINER is up ==="
    return 0
  fi

  echo "error: $CONTAINER does not answer HTTP, last log lines:" >&2
  "${DOCKER[@]}" logs --tail 40 "$CONTAINER" >&2 || true
  echo "Rolling back to the previous container..." >&2
  "${DOCKER[@]}" rm -f "$CONTAINER" >/dev/null 2>&1 || true
  if "${DOCKER[@]}" container inspect "$CONTAINER-prev" >/dev/null 2>&1; then
    "${DOCKER[@]}" rename "$CONTAINER-prev" "$CONTAINER"
    "${DOCKER[@]}" start "$CONTAINER" >/dev/null || true
  fi
  return 1
}

# Starts the app container with the Traefik labels of nokan.nkdlab.space.
start_container() {
  "${DOCKER[@]}" run -d --name "$CONTAINER" \
    --restart unless-stopped \
    --network "$NETWORK" \
    --env-file "$ENV_FILE" \
    -v "$VOLUME:/app/storage" \
    -l "traefik.enable=true" \
    -l "traefik.http.routers.nokan.rule=$HOST_RULE" \
    -l "traefik.http.routers.nokan.entrypoints=websecure" \
    -l "traefik.http.routers.nokan.tls.certresolver=cf" \
    -l "traefik.http.services.nokan.loadbalancer.server.port=3000" \
    "$1" >/dev/null
}

# True once the app inside the container answers on :3000 and reaches the database:
# an MCP call with an unknown token is looked up in the database and must get 401
# (500 means the schema or the connection is broken).
wait_http() {
  local i
  for i in $(seq 1 "$HEALTH_RETRIES"); do
    if "${DOCKER[@]}" exec "$CONTAINER" node -e 'fetch("http://127.0.0.1:3000/api/mcp",{method:"POST",headers:{Authorization:"Bearer nmcp_at_healthcheck"}}).then(r=>process.exit(r.status===401?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1; then
      return 0
    fi
    echo "Waiting for $CONTAINER to answer... ($i/$HEALTH_RETRIES)"
    sleep "$HEALTH_INTERVAL"
  done
  return 1
}

# The script arrives on stdin (bash -s); detach stdin so docker cannot swallow the rest of it.
main "$@" < /dev/null
