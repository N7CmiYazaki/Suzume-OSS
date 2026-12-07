#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo_dir/suzume/api"
cargo build --locked

export APP_ENV=development
export DATABASE_URL=
export PORT="${SUZUME_TEST_PORT:-8090}"
export JWT_SIGNING_KEY="$(openssl rand -hex 32)"
export TOTP_ENCRYPTION_KEY="$(openssl rand -hex 32)"
api_log="$(mktemp)"
./target/debug/suzume-api >"$api_log" 2>&1 &
api_pid=$!

cleanup() {
  local status=$?
  kill "$api_pid" 2>/dev/null || true
  wait "$api_pid" 2>/dev/null || true
  if (( status != 0 )); then
    cat "$api_log" >&2
  fi
  rm -f "$api_log"
}
trap cleanup EXIT

base_url="http://127.0.0.1:$PORT"
curl --fail --silent --show-error --retry 15 --retry-connrefused --retry-delay 1 \
  "$base_url/health" | jq -e '.status == "ok"'
kill -0 "$api_pid"
curl --fail --silent --show-error "$base_url/ready" | jq -e '.status == "ready"'
curl --fail --silent --show-error "$base_url/openapi.json" |
  jq -e '.info.title == "Suzume API" and (.paths["/api/v1/auth/login"] | has("post"))'
