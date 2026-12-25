#!/usr/bin/env bash
# Run only against an ephemeral container without a host data mount.
set -euo pipefail
engine=${CONTAINER_ENGINE:-docker}
id=$("$engine" run --init --detach --publish 127.0.0.1::3000 "$1")
trap '"$engine" logs "$id"; "$engine" rm -fv "$id" >/dev/null' EXIT
base="http://$("$engine" port "$id" 3000/tcp)"
curl --max-time 5 --retry 8 --retry-delay 1 --retry-all-errors -fs "$base/health" | jq -e '.ok == true'
curl -fsS "$base/" | grep -qi '<!doctype html>'
# With --init the application is a child of PID 1. Check Node itself,
# not a separate docker exec process (which starts as root).
"$engine" exec "$id" sh -ec '
  for p in /proc/[0-9]*; do
    grep -azFxq "dist-server/server.js" "$p/cmdline" || continue
    grep -Eq "^Uid:[[:space:]]+99[[:space:]]+99[[:space:]]" "$p/status" || continue
    grep -Eq "^Gid:[[:space:]]+100[[:space:]]+100[[:space:]]" "$p/status" || continue
    grep -Eq "^Umask:[[:space:]]+0002$" "$p/status" && exit 0
  done
  echo "Cashflow server with UID 99, GID 100 and umask 002 not found" >&2
  exit 1'
"$engine" exec --user 99:100 "$id" test -w /data/cashflow.sqlite
curl -fsS "$base/api" | jq -e 'has("data") and has("version")'
