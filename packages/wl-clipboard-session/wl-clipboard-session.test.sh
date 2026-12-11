#!/usr/bin/env bash
# Tests wl-clipboard-session.sh against a stand-in tool that prints the
# WAYLAND_DISPLAY it sees and its arguments. socat holds the fake compositor
# sockets.
#
# Usage: wl-clipboard-session.test.sh <wl-clipboard-session script>
set -euo pipefail

script=$(realpath "$1")
work=$(mktemp -d)
pids=()
cleanup() {
  kill "${pids[@]}" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

stub=$work/stub
{
  printf '#!%s\n' "$(command -v bash)"
  cat <<'STUB'
printf '%s %s\n' "${WAYLAND_DISPLAY-<unset>}" "$*"
STUB
} >"$stub"
chmod +x "$stub"

listen() {
  socat "UNIX-LISTEN:$1,fork" /dev/null 2>/dev/null &
  pids+=($!)
  while [ ! -S "$1" ]; do sleep 0.05; done
}

expect() {
  local want=$1 got
  shift
  got=$("$@")
  if [ "$got" != "$want" ]; then
    printf 'FAIL: %s\n  want: %s\n  got:  %s\n' "$*" "$want" "$got" >&2
    exit 1
  fi
}

run=$work/run
mkdir -p "$run"
export XDG_RUNTIME_DIR=$run

# No socket: the tool runs unchanged.
expect '<unset> -l' env -u WAYLAND_DISPLAY bash -euo pipefail "$script" "$stub" -l
expect 'wayland-7 -l' env WAYLAND_DISPLAY=wayland-7 bash -euo pipefail "$script" "$stub" -l

listen "$run/wayland-1"
listen "$run/wayland-2"
listen "$run/wayland-3.lock"
touch -d '2000-01-01' "$run/wayland-1"
touch -d '2001-01-01' "$run/wayland-2"
# A regular file is no compositor socket, however new.
: >"$run/wayland-4"

# Set and valid: left alone, even when a newer socket exists.
expect 'wayland-1 --type image/png' env WAYLAND_DISPLAY=wayland-1 bash -euo pipefail "$script" "$stub" --type image/png
expect "$run/wayland-1 -l" env WAYLAND_DISPLAY="$run/wayland-1" bash -euo pipefail "$script" "$stub" -l

# Unset or stale: the newest socket, never the .lock or the regular file.
expect 'wayland-2 -l' env -u WAYLAND_DISPLAY bash -euo pipefail "$script" "$stub" -l
expect 'wayland-2 -l' env WAYLAND_DISPLAY=wayland-7 bash -euo pipefail "$script" "$stub" -l

echo ok
