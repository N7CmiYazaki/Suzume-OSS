#!/usr/bin/env bash
set -euo pipefail

package=$1
workspace=$(mktemp -d)
server_pid=
cleanup() {
  if [[ -n $server_pid ]]; then kill "$server_pid" 2>/dev/null || true; fi
  rm -rf "$workspace"
}
trap cleanup EXIT

cd "$workspace"
mkdir default selected
cd default
npm install "$package" --no-audit --no-fund
cli=./node_modules/.bin/suzume
"$cli" init
cmp node_modules/@mgtc.jp/suzume/LICENSE suzume-api/LICENSE
test -f suzume-api/src/auth.rs
test -f suzume-api/migrations/0006_unify_administrator.sql
grep -Eq '^SUZUME_SETUP_KEY=[[:xdigit:]]{64}$' suzume-api/.env
grep -Eq '^JWT_SIGNING_KEY=[[:xdigit:]]{64}$' suzume-api/.env
grep -Eq '^TOTP_ENCRYPTION_KEY=[[:xdigit:]]{64}$' suzume-api/.env
if "$cli" init suzume-api; then
  echo 'init must refuse an existing directory' >&2
  exit 1
fi

cd ../selected
SUZUME_LANGUAGE=Go npm install "$package" --no-audit --no-fund
cli=./node_modules/.bin/suzume
"$cli" init go-api
"$cli" init cpp-api --language c++
"$cli" init js-api --language js
"$cli" init ts-api --language ts
for project in go-api cpp-api js-api ts-api; do
  cmp node_modules/@mgtc.jp/suzume/LICENSE "$project/LICENSE"
done
test ! -e go-api/Cargo.toml

(cd go-api && go build -buildvcs=false -o suzume-api .)
cmake -S cpp-api -B cpp-api/build
cmake --build cpp-api/build --parallel 2

check_server() {
  PORT=18264 "$@" >server.log 2>&1 &
  server_pid=$!
  if ! curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 1 \
    http://127.0.0.1:18264/health | grep -Fx '{"status":"ok"}'; then
    cat server.log >&2
    return 1
  fi
  curl --fail --silent --show-error http://127.0.0.1:18264/ready | grep -Fx '{"status":"ready"}'
  kill "$server_pid"
  wait "$server_pid" || true
  server_pid=
}

check_server ./go-api/suzume-api
check_server ./cpp-api/build/suzume-api
check_server node js-api/server.mjs
check_server node --experimental-strip-types ts-api/server.mts
