#!/bin/sh
# Runs one headless Claude Code session inside a herdr-core terminal and bridges
# its stdin and stdout to files the agent-chat mod reaches with `exec`.
#
# Usage: sh relay.sh <dir> <program> [args...]; a relative <dir> is in $HOME.
#
# - `<dir>/in` is a named pipe. The mod appends one stream-json line per write;
#   the program reads it as its stdin. The relay holds the pipe open for reading
#   and writing, so the program never reads end-of-file between two messages.
# - `<dir>/out.jsonl` receives every line the program writes to stdout, flushed
#   per line. The mod reads it from a byte offset.
# - `<dir>/err.log` receives the program's stderr.
#
# The program's state reaches herdr-core as OSC 7501 on the terminal. The
# `claude-herdr-status` hooks report idle, working, done and the repository
# labels: they find this terminal through the relay, the first ancestor whose
# stdin is the terminal. A permission prompt answered by the host fires no hook,
# so the relay reports `blocked` when a `can_use_tool` control request arrives,
# and `working` at the next user event: the tool result that follows the answer.
set -u
dir=$1
case $dir in /*) ;; *) dir=$HOME/$dir ;; esac
shift
umask 077
mkdir -p "$dir" || exit 1
[ -p "$dir/in" ] || mkfifo "$dir/in" || exit 1
: >>"$dir/out.jsonl"
exec 3<>"$dir/in"
printf 'agent-chat session, files in %s\n' "$dir"
"$@" <&3 2>>"$dir/err.log" | awk -v out="$dir/out.jsonl" '
  function report(s, k) { printf "\033]7501;state=%s:app=claude-code%s\033\\", s, (k == "" ? "" : ":kind=" k); fflush() }
  { print >> out; fflush(out) }
  index($0, "{\"type\":\"control_request\"") == 1 && index($0, "\"subtype\":\"can_use_tool\"") > 0 {
    report("blocked", "permission"); blocked = 1; next
  }
  blocked && index($0, "{\"type\":\"user\"") == 1 {
    report("working", ""); blocked = 0
  }
'
printf '{"type":"agent_chat_exit"}\n' >>"$dir/out.jsonl"
