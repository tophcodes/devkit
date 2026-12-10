#!/usr/bin/env bash
# pt: run a command in a popup terminal.
#
# hc starts the command in a child terminal with its own tty, which herdr-app
# shows as a popup, and waits for it like a shell. In Claude Code, `! pt <cmd>`
# is `! <cmd>` for commands that ask for input: a PIN, a password, a prompt.
#
# hc options go before the command: `pt --name rekey just rekey`.
if [ $# -eq 0 ]; then
  echo "usage: pt [hc run options] <command> [args...]" >&2
  exit 2
fi

opts=()
capture=yes
while [ $# -gt 0 ]; do
  case $1 in
    --on | --bg) capture= ;;&
    --name | --cwd | --on | --label | --parent | --timeout)
      opts+=("$1" "$2")
      shift 2
      ;;
    --*)
      opts+=("$1")
      shift
      ;;
    *) break ;;
  esac
done

# The child terminal takes its environment from herdr-app, which holds the
# desktop's display. The pinentry wrapper picks pinentry-qt whenever a display
# is set, and a Qt dialog is no prompt in the popup. Without both variables it
# picks pinentry-curses on the popup's tty.
#
# hc run returns after --timeout seconds and leaves the command running; 30
# minutes covers a full `agenix rekey` with a touch per secret.
#
# The popup prints its working directory and the command before running it,
# so Toph sees where and what a prompt belongs to.
#
# hc run prints what the popup's screen shows: the banner, the command's
# stdout and its stderr in one stream. When pt's stdout is no terminal, the
# command's stdout goes to a file instead, pt prints the screen to stderr and
# then the file to stdout, so `pt age -d x.age | jq` gets only the command's
# stdout. With --on or --bg nothing waits for the file here, and pt passes the
# screen through as it is.
run=(hc run --timeout 1800 "${opts[@]}" env -u WAYLAND_DISPLAY -u DISPLAY)
# shellcheck disable=SC2016 # expanded by the inner bash
banner='printf "\033[2m%s\033[0m\n\$ %s\n\n" "$PWD" "${*@Q}"'
if [ -t 1 ] || [ -z "$capture" ]; then
  exec "${run[@]}" bash -c "$banner"'; exec "$@"' pt "$@"
fi
out=$(mktemp)
trap 'rm -f "$out"' EXIT
code=0
# shellcheck disable=SC2016 # expanded by the inner bash
"${run[@]}" PT_STDOUT="$out" bash -c "$banner"'; exec "$@" >"$PT_STDOUT"' pt "$@" >&2 || code=$?
cat "$out"
exit "$code"
