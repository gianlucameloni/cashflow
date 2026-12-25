#!/usr/bin/env bash
# Run only against an ephemeral container without a host data mount.
set -euo pipefail
engine=${CONTAINER_ENGINE:-docker}
id=$("$engine" run --init --detach --publish 127.0.0.1::3000 "$1")
trap '"$engine" logs "$id"; "$engine" rm -fv "$id" >/dev/null' EXIT
base="http://$("$engine" port "$id" 3000/tcp)"
curl --max-time 5 --retry 8 --retry-delay 1 --retry-all-errors -fs "$base/health" | jq -e '.ok == true'
curl -fsS "$base/" | grep -qi '<!doctype html>'
test "$("$engine" exec "$id" id -u)" != 0
"$engine" exec "$id" test -w /data
curl -fsS "$base/api" | jq -e 'has("data") and has("version")'
