#!/bin/sh
set -eu

fail() { echo "cashflow: $*" >&2; exit 1; }
mask=${UMASK:-002}
case "$mask" in
  [0-7][0-7][0-7]|0[0-7][0-7][0-7]) umask "$mask" ;;
  *) fail 'UMASK must be an octal permission mask' ;;
esac

# An explicit Docker --user owns its own mount preparation.
if [ "$(id -u)" != 0 ]; then
  exec "$@"
fi

uid=${PUID:-99}
gid=${PGID:-100}
for n in "$uid" "$gid"; do
  case "$n" in
    0*|*[!0-9]*) fail 'PUID and PGID must be positive decimal IDs without leading zeros' ;;
  esac
  [ "$n" -le 2147483647 ] || fail 'ID out of range'
done

# Only touch the dedicated container mount and SQLite files. Never follow links.
[ "${DATA_DIR:-/data}" = /data ] || fail 'Mount the database directory at /data'
[ -d /data ] && [ ! -L /data ] || fail 'Expected a directory at /data'
for path in /data /data/cashflow.sqlite /data/cashflow.sqlite-journal /data/cashflow.sqlite-wal /data/cashflow.sqlite-shm; do
  [ ! -L "$path" ] || fail "Unexpected symlink: $path"
  [ -e "$path" ] || continue
  if [ "$path" != /data ]; then
    [ -f "$path" ] && [ "$(stat -c %h "$path")" = 1 ] || fail "Unexpected file: $path"
  fi
  if [ "$(stat -c '%u:%g' "$path")" != "$uid:$gid" ]; then
    chown -h "$uid:$gid" "$path" || fail "Cannot set $uid:$gid on $path"
  fi
done
exec setpriv --reuid="$uid" --regid="$gid" --clear-groups --no-new-privs "$@"
