#!/usr/bin/env bash
# Runs a wl-clipboard tool against the running Wayland compositor. When
# WAYLAND_DISPLAY is unset or names no socket, the script sets it to the newest
# `wayland-*` socket in the runtime directory and skips `*.lock` entries. With
# no socket found, the tool runs with the environment unchanged and reports its
# own error.
#
# Usage: wl-clipboard-session <tool> [args...]
real=$1
shift
runtime=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}
display=${WAYLAND_DISPLAY:-}

# libwayland reads an absolute WAYLAND_DISPLAY as the socket path itself.
case $display in
  /*) socket=$display ;;
  *) socket=$runtime/$display ;;
esac

if [ -z "$display" ] || [ ! -S "$socket" ]; then
  newest=
  for candidate in "$runtime"/wayland-*; do
    case $candidate in *.lock) continue ;; esac
    [ -S "$candidate" ] || continue
    if [ -z "$newest" ] || [ "$candidate" -nt "$newest" ]; then
      newest=$candidate
    fi
  done
  if [ -n "$newest" ]; then
    export WAYLAND_DISPLAY="${newest##*/}"
  fi
fi

exec "$real" "$@"
