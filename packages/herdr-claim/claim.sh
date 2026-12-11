#!/usr/bin/env bash
# An agent declares the OpenSpec tasks it takes on, so the workbench monitor
# can count its progress from their checkboxes in the change's tasks.md.
#
#   herdr-claim <change> <task-id>...   set the label
#   herdr-claim --clear                 remove the label
#
# The label `herdr.tasks` on the caller's herdr-core terminal holds
# `<change>:<id>,<id>,...`, for example `retire-nomad:2.1,2.2,2.3`. A change
# name holds no ":", so a reader splits at the first ":" and then at ",".
#
# The change is a folder `openspec/changes/<change>/` with a tasks.md in the
# repository of the current folder (jj's root, else git's). Each task id has
# to appear there as a checkbox line `- [ ] <id> ...`; anything else fails
# with exit 2 and sets nothing. Outside a herdr-core terminal (no
# HC_TERMINAL_ID) it prints what it would set and exits 0.
set -euo pipefail

usage() {
  echo "usage: herdr-claim <change> <task-id>... | herdr-claim --clear" >&2
  exit 2
}

set_label() {
  if [ -z "${HC_TERMINAL_ID:-}" ]; then
    echo "herdr-claim: not in a herdr-core terminal; would set $1"
    exit 0
  fi
  hc label "$HC_TERMINAL_ID" "$1" >/dev/null
}

[ $# -gt 0 ] || usage
if [ "$1" = --clear ]; then
  [ $# -eq 1 ] || usage
  set_label "herdr.tasks="
  exit 0
fi
[ $# -ge 2 ] || usage
change="$1"
shift

repo="$(jj root 2>/dev/null || git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$repo" ]; then
  echo "herdr-claim: $PWD is in no jj or git repository" >&2
  exit 2
fi
if [[ -z $change || $change == */* || $change == *:* ]]; then
  echo "herdr-claim: '$change' is no change name" >&2
  exit 2
fi
tasks="$repo/openspec/changes/$change/tasks.md"
if [ ! -f "$tasks" ]; then
  echo "herdr-claim: $tasks does not exist" >&2
  exit 2
fi

known="$(sed -nE 's/^[[:space:]]*- \[[ xX]\] ([0-9][0-9.]*[0-9])[[:space:]].*/\1/p' "$tasks")"
for id in "$@"; do
  if ! grep -qxF -- "$id" <<<"$known"; then
    echo "herdr-claim: no task $id in $tasks" >&2
    exit 2
  fi
done

ids="$(printf '%s\n' "$@" | awk '!s[$0]++' | paste -sd,)"
set_label "herdr.tasks=$change:$ids"
