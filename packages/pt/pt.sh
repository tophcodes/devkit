#!/usr/bin/env bash
# pt: run a command in a popup terminal over the herdr session it is called from.
#
#   pt [--async] [--name <title>] [--out <file>] [--no-wait] [--] <command>...
#
# pt's own flags come before the command; the first word that is no flag starts
# the command. The command words are joined with spaces into one line that bash
# runs, as ssh does: `pt 'git log | head'` and `pt tuicr -r @- --stdout` both work.
#
# pt starts the command in a new herdr-core terminal, a child of the calling
# terminal ($HC_TERMINAL_ID), with these labels:
# - `pt.title`: the --name title, else the command line cut to 48 characters.
# - `pt.space`: the `herdr.space` label of the caller or of its nearest
#   ancestor that has one. Without such an ancestor the label is missing.
# - `pt.caller`: the caller's address.
# herdr-app's sidebar (mod wb-side) opens every terminal with a `pt.space`
# label as a floating terminal over the work area of that space, and lists it
# under the space until the terminal ends. pt itself only talks to herdr-core,
# so it works the same on a machine without herdr-app.
#
# In the popup, stdin is the terminal. stdout and stderr each go through tee,
# which copies them to the terminal and to a file. A program that draws its
# interface on /dev/tty (tuicr, fzf, gum) works as usual and its output comes
# back. A program that wants stdout itself to be a terminal (vim, less, htop)
# sees a pipe: it draws through tee, but its screen ends up in the output.
#
# Without --async, pt waits for the command, prints its stdout and stderr on
# its own, and exits with its exit code. Meanwhile it reports the caller as
# `blocked` (OSC 7501 on the caller's terminal, kind `question`), so herdr shows
# the session as waiting for the person, and restores the caller's status
# afterwards. When pt ends before the command (a Bash tool timeout, Ctrl-C),
# the popup keeps running and delivers the output as with --async.
#
# With --async, pt returns at once. When the command ends, the popup types its
# exit code and output into the caller's terminal (`hc send`), or with
# --out writes the command's stdout to that file instead.
#
# After the command, the popup prints `[finished with <code>. Press Enter to
# exit]`, bold, green for 0 and red otherwise, and closes on Enter; --no-wait
# closes it at once.
#
# The popup's command runs without DISPLAY and WAYLAND_DISPLAY, so the
# pinentry wrapper picks pinentry-curses on the popup's terminal and a PIN
# prompt shows there, not as a dialog on the desktop.
#
# `pt --popup <dir>` is the side that runs in the popup terminal; <dir> holds
# the command and the results the two sides exchange.
set -euo pipefail

usage() {
  echo "usage: pt [--async] [--name <title>] [--out <file>] [--no-wait] [--] <command>..." >&2
  exit 2
}

# The pseudo-terminal the caller's program reads from: the first ancestor
# whose stdin is a /dev/pts device. Empty when there is none.
caller_tty() {
  local pid=$$ target
  while [ "$pid" -gt 1 ]; do
    target="$(readlink "/proc/$pid/fd/0" 2>/dev/null || true)"
    case "$target" in
      /dev/pts/*)
        printf '%s\n' "$target"
        return
        ;;
    esac
    pid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    [ -n "$pid" ] || return 0
  done
}

# The `herdr.space` label of a terminal or of its nearest ancestor with one.
space_of() {
  local t=$1 json space seen=" "
  while [ -n "$t" ] && [[ $seen != *" $t "* ]]; do
    seen="$seen$t "
    json="$(hc get "$t" --json 2>/dev/null)" || return 0
    space="$(jq -r '.labels."herdr.space" // empty' <<<"$json")"
    if [ -n "$space" ]; then
      printf '%s\n' "$space"
      return
    fi
    t="$(jq -r '.parent // empty' <<<"$json")"
  done
}

# The OSC 7501 report that restores a status as `hc get` shows it; `clear` for null.
encode_status() {
  jq -r '
    def b64: if . == null or . == "" then empty else @base64 end;
    if . == null then "state=clear"
    else ["state=\(.state)"]
      + (if .kind then ["kind=\(.kind)"] else [] end)
      + (if .progress != null then ["progress=\(.progress)"] else [] end)
      + (if (.app // "") != "" then ["app=\(.app)"] else [] end)
      + ([.title | b64] | map("title=" + .))
      + ([.msg | b64] | map("msg=" + .))
      | join(":")
    end'
}

report() {
  [ -n "$tty" ] || return 0
  printf '\033]7501;%s\033\134' "$1" >"$tty" 2>/dev/null || true
}

# ---- the popup side ---------------------------------------------------------

# Types the result into the caller's terminal. `hc send` waits for a draft the
# person is typing and refuses while the caller is blocked; it is tried again
# every five seconds for ten minutes.
deliver_message() {
  local dir=$1 code=$2 caller title msg tries=0
  caller="$(<"$dir/caller")"
  title="$(<"$dir/title")"
  msg="pt: \"$title\" finished with exit code $code."
  if [ -s "$dir/stdout" ]; then
    msg+=$'\n--- stdout ---\n'"$(<"$dir/stdout")"
  fi
  if [ -s "$dir/stderr" ]; then
    msg+=$'\n--- stderr ---\n'"$(<"$dir/stderr")"
  fi
  [ -s "$dir/stdout" ] || [ -s "$dir/stderr" ] || msg+=" No output."
  until hc send "$caller" "$msg" >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 120 ]; then
      echo "pt: could not send the output to $caller; it stays in $dir" >&2
      return 1
    fi
    sleep 5
  done
}

popup() {
  local dir=$1 cmd mode wait front code=0 to te color
  cmd="$(<"$dir/cmd")"
  mode="$(<"$dir/mode")"
  wait="$(<"$dir/wait")"
  front="$(cat "$dir/front" 2>/dev/null || true)"

  printf '\033[2m%s\033[0m\n$ %s\n\n' "$PWD" "$cmd" >&2

  # Ctrl-C ends the command; this side goes on to report its exit code. The
  # background tees ignore SIGINT, as every background job of a script does.
  trap ':' INT
  mkfifo "$dir/stdout.fifo" "$dir/stderr.fifo"
  tee "$dir/stdout" <"$dir/stdout.fifo" &
  to=$!
  tee "$dir/stderr" <"$dir/stderr.fifo" >&2 &
  te=$!
  env -u WAYLAND_DISPLAY -u DISPLAY bash -c "$cmd" >"$dir/stdout.fifo" 2>"$dir/stderr.fifo" || code=$?
  wait "$to" "$te" || true
  trap - INT

  # rename(2) is atomic: the waiting pt and this side never both take the result.
  # This side takes it only when no pt waits for it any more.
  printf '%s\n' "$code" >"$dir/code.tmp"
  mv "$dir/code.tmp" "$dir/code"
  if [ "$mode" = block ]; then
    while [ -e "$dir/code" ] && kill -0 "$front" 2>/dev/null; do
      sleep 0.2
    done
  fi
  if mv "$dir/code" "$dir/taken" 2>/dev/null; then
    if [ "$mode" = out ]; then
      cp "$dir/stdout" "$(<"$dir/out")" || echo "pt: could not write $(<"$dir/out")" >&2
      rm -rf "$dir"
    elif deliver_message "$dir" "$code"; then
      rm -rf "$dir"
    fi
  fi

  if [ "$wait" = yes ]; then
    color=31
    [ "$code" -ne 0 ] || color=32
    printf '\n\033[1;%sm[finished with %s. Press Enter to exit]\033[0m' "$color" "$code"
    read -r _ || true
  fi
  exit "$code"
}

if [ "${1:-}" = --popup ]; then
  [ $# -eq 2 ] || usage
  popup "$2"
fi

# ---- the calling side -------------------------------------------------------

async=no
title=""
out=""
wait=yes
while [ $# -gt 0 ]; do
  case $1 in
    --async) async=yes ;;
    --no-wait) wait=no ;;
    --name | --out)
      [ $# -ge 2 ] || usage
      if [ "$1" = --name ]; then title=$2; else out=$2; fi
      shift
      ;;
    --)
      shift
      break
      ;;
    -*) usage ;;
    *) break ;;
  esac
  shift
done
[ $# -gt 0 ] || usage
if [ -n "$out" ] && [ "$async" = no ]; then
  echo "pt: --out needs --async" >&2
  exit 2
fi
caller="${HC_TERMINAL_ID:-}"
if [ -z "$caller" ]; then
  echo "pt: needs a herdr-core terminal (HC_TERMINAL_ID is not set)" >&2
  exit 2
fi

cmd="$*"
if [ -z "$title" ]; then
  title="${cmd//$'\n'/ }"
  [ "${#title}" -le 48 ] || title="${title:0:47}…"
fi

dir="$(mktemp -d "${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/pt.XXXXXX")"
printf '%s' "$cmd" >"$dir/cmd"
printf '%s' "$title" >"$dir/title"
printf '%s' "$caller" >"$dir/caller"
printf '%s' "$wait" >"$dir/wait"
if [ -n "$out" ]; then
  realpath -m -- "$out" >"$dir/out"
  printf out >"$dir/mode"
elif [ "$async" = yes ]; then
  printf message >"$dir/mode"
else
  printf block >"$dir/mode"
  printf '%s' "$$" >"$dir/front"
fi

space="$(space_of "$caller")"
[ -n "$space" ] || echo "pt: $caller belongs to no herdr space, so no popup opens; hc attach reaches the terminal" >&2
labels=(--label "pt.title=$title" --label "pt.caller=$caller")
[ -z "$space" ] || labels+=(--label "pt.space=$space")
self="$(realpath "$0")"
if ! started="$(hc run --bg --json --rm --no-notify --cwd "$PWD" "${labels[@]}" -- "$self" --popup "$dir")"; then
  rm -rf "$dir"
  echo "pt: hc could not start the popup terminal" >&2
  exit 1
fi
popup_at="$(jq -r '.address // empty' <<<"$started")"

if [ "$async" = yes ]; then
  echo "pt: \"$title\" runs in $popup_at; its output goes to ${out:-$caller} when it ends"
  exit 0
fi

tty="$(caller_tty)"
before="$(hc get "$caller" --json 2>/dev/null | jq -c '.status' 2>/dev/null || true)"
[ -n "$before" ] || before=null
app="$(jq -r '.app // empty' <<<"$before" 2>/dev/null || true)"
report "state=blocked:kind=question:app=${app:-pt}"
restore() { report "$(encode_status <<<"$before")"; }
# A pt that ends early leaves the result to the popup, which sends it as a message.
trap 'restore; exit 130' INT
trap 'restore; exit 143' TERM HUP

ended() {
  local state
  state="$(hc get "$popup_at" --json 2>/dev/null | jq -r '.state // empty' 2>/dev/null || true)"
  [ -z "$state" ] || [ "$state" = finished ]
}

i=0
while ! mv "$dir/code" "$dir/taken" 2>/dev/null; do
  i=$((i + 1))
  if [ $((i % 25)) -eq 0 ] && ended; then
    mv "$dir/code" "$dir/taken" 2>/dev/null && break
    restore
    rm -rf "$dir"
    echo "pt: the popup terminal $popup_at ended before the command did" >&2
    exit 1
  fi
  sleep 0.2
done
restore
trap - INT TERM HUP
code="$(<"$dir/taken")"
cat "$dir/stdout"
cat "$dir/stderr" >&2
rm -rf "$dir"
exit "$code"
