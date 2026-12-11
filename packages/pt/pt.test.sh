#!/usr/bin/env bash
# Tests pt against a stand-in for hc. The stand-in runs the popup side in a
# pseudo-terminal through util-linux `script`, types the keys in $STUB/keys
# into it, and keeps its screen in $STUB/screen. A stand-in TUI draws on
# /dev/tty, reads a line there, prints `review: <line>` on stdout and `warn`
# on stderr, and exits with 3.
#
# Usage: pt.test.sh <pt script>
set -euo pipefail

pt_src=$(realpath "$1")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STUB="$work/stub" XDG_RUNTIME_DIR="$work/run"
mkdir -p "$STUB/terms" "$work/bin" "$XDG_RUNTIME_DIR"
install -m 755 "$pt_src" "$work/bin/pt"

cat >"$work/bin/hc" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
cmd=$1
shift
case $cmd in
  get)
    cat "$STUB/terms/$1.json" 2>/dev/null || exit 1
    ;;
  send)
    printf '%s\n' "$2" >>"$STUB/sent"
    ;;
  run)
    printf '%s\n' "$*" >"$STUB/run.args"
    while [ "$1" != -- ]; do shift; done
    shift
    printf '{"address":"t99","state":"live"}' >"$STUB/terms/t99.json"
    # A session of its own, as herdr-core gives it: the caller's end does not end it.
    setsid popup-host "$(printf '%q ' "$@")" </dev/null >/dev/null 2>&1 &
    printf '{"address":"t99"}\n'
    ;;
  *)
    echo "stub hc: unexpected $cmd" >&2
    exit 1
    ;;
esac
EOF
chmod +x "$work/bin/hc"

cat >"$work/bin/popup-host" <<'EOF'
#!/usr/bin/env bash
feed() {
  while IFS= read -r k; do
    sleep 1
    printf '%s\r' "$k"
  done <"$STUB/keys"
  sleep 2
}
feed | script -qfec "$1" "$STUB/screen" >/dev/null 2>&1 || true
rm -f "$STUB/terms/t99.json"
EOF
chmod +x "$work/bin/popup-host"

cat >"$work/bin/fake-tui" <<'EOF'
#!/usr/bin/env bash
printf '\033[?1049h[ fake review UI ]' >/dev/tty
IFS= read -r line </dev/tty
printf '\033[?1049l' >/dev/tty
echo "review: $line"
echo warn >&2
exit 3
EOF
chmod +x "$work/bin/fake-tui"
# The Nix build sandbox has no /usr/bin/env.
sed -i "1s|.*|#!$BASH|" "$work"/bin/*
export PATH="$work/bin:$PATH"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}
reset() {
  rm -f "$STUB/sent" "$STUB/run.args" "$STUB/screen" "$STUB/terms/t99.json"
  printf '%s\n' "$@" >"$STUB/keys"
}
# Waits up to 20 seconds for a file to exist.
await() {
  for _ in $(seq 100); do
    [ -e "$1" ] && return 0
    sleep 0.2
  done
  fail "timed out waiting for $1"
}
await_gone() {
  for _ in $(seq 100); do
    [ -e "$1" ] || return 0
    sleep 0.2
  done
  fail "timed out waiting for $1 to go"
}

printf '{"address":"t1","labels":{"herdr.space":"sp1"},"parent":null,"status":{"app":"claude-code","state":"working"}}' >"$STUB/terms/t1.json"
printf '{"address":"t2","labels":{},"parent":"t1","status":null}' >"$STUB/terms/t2.json"
export HC_TERMINAL_ID=t1
cd "$work"

echo "blocking: output, exit code, labels, status"
reset "looks good" ""
code=0
script -qfec "pt fake-tui >'$work/out' 2>'$work/err'; echo \"code=\$?\" >'$work/code'" "$work/front" </dev/null >/dev/null 2>&1 || code=$?
[ "$(cat "$work/out")" = "review: looks good" ] || fail "stdout: $(cat "$work/out")"
grep -qx warn "$work/err" || fail "stderr: $(cat "$work/err")"
[ "$(cat "$work/code")" = code=3 ] || fail "exit code: $(cat "$work/code")"
grep -q -- '--label pt.title=fake-tui --label pt.caller=t1 --label pt.space=sp1' "$STUB/run.args" || fail "labels: $(cat "$STUB/run.args")"
grep -qF $'\e]7501;state=blocked:kind=question:app=claude-code\e\\' "$work/front" || fail "no blocked report"
grep -qF $'\e]7501;state=working:app=claude-code\e\\' "$work/front" || fail "status not restored"
await_gone "$STUB/terms/t99.json"
grep -qF '[finished with 3. Press Enter to exit]' "$STUB/screen" || fail "no finish line"
grep -qF '[ fake review UI ]' "$STUB/screen" || fail "the TUI did not draw"
[ ! -e "$STUB/sent" ] || fail "blocking mode sent a message"
[ -z "$(ls "$XDG_RUNTIME_DIR")" ] || fail "state left behind"

echo "async: the output arrives as a message"
reset "ok" ""
out=$(pt --async --name 'Review XYZ' fake-tui)
[[ $out == *'"Review XYZ" runs in t99'* ]] || fail "async reply: $out"
grep -q -- '--label pt.title=Review XYZ' "$STUB/run.args" || fail "title label"
await "$STUB/sent"
grep -qF 'pt: "Review XYZ" finished with exit code 3.' "$STUB/sent" || fail "message: $(cat "$STUB/sent")"
grep -qx 'review: ok' "$STUB/sent" || fail "message stdout"
grep -qx warn "$STUB/sent" || fail "message stderr"
await_gone "$STUB/terms/t99.json"

echo "async --out: stdout goes to the file, --no-wait closes at once"
reset "to file"
pt --async --no-wait --out result.txt fake-tui >/dev/null
await_gone "$STUB/terms/t99.json"
[ "$(cat "$work/result.txt")" = "review: to file" ] || fail "out file: $(cat "$work/result.txt")"
[ ! -e "$STUB/sent" ] || fail "--out sent a message"
! grep -qF 'Press Enter' "$STUB/screen" || fail "--no-wait waited"

echo "a pipeline in one word, green finish line"
reset ""
script -qfec "pt 'printf \"a\\nb\\nc\\n\" | head -2' >'$work/out'; echo \"code=\$?\" >'$work/code'" /dev/null </dev/null >/dev/null 2>&1
[ "$(cat "$work/out")" = $'a\nb' ] || fail "pipeline: $(cat "$work/out")"
[ "$(cat "$work/code")" = code=0 ] || fail "pipeline exit code"
await_gone "$STUB/terms/t99.json"
grep -qF $'\e[1;32m[finished with 0.' "$STUB/screen" || fail "finish line not green"

echo "a pt that ends early leaves the result to the popup"
reset "late" ""
script -qfec "pt fake-tui" /dev/null </dev/null >/dev/null 2>&1 &
await "$STUB/terms/t99.json"
sleep 0.5
pkill -TERM -f "$work/bin/pt fake-tui" || true
await "$STUB/sent"
grep -qx 'review: late' "$STUB/sent" || fail "early end: $(cat "$STUB/sent")"
await_gone "$STUB/terms/t99.json"

echo "the space comes from the nearest ancestor with one"
reset ""
HC_TERMINAL_ID=t2 pt --async --no-wait true >/dev/null
grep -q -- '--label pt.caller=t2 --label pt.space=sp1' "$STUB/run.args" || fail "ancestor space: $(cat "$STUB/run.args")"
await_gone "$STUB/terms/t99.json"

echo "the default title is the command line, cut to 48 characters"
reset ""
pt --async --no-wait echo "$(printf 'x%.0s' $(seq 60))" >/dev/null
grep -q -- "--label pt.title=echo $(printf 'x%.0s' $(seq 42))… " "$STUB/run.args" || fail "title: $(cat "$STUB/run.args")"
await_gone "$STUB/terms/t99.json"

echo "usage errors"
for args in "" "--out x true" "--bogus true" "--name"; do
  code=0
  # shellcheck disable=SC2086 # the cases are word lists
  pt $args >/dev/null 2>&1 || code=$?
  [ "$code" -eq 2 ] || fail "pt $args exited $code"
done
code=0
HC_TERMINAL_ID='' pt true >/dev/null 2>&1 || code=$?
[ "$code" -eq 2 ] || fail "without HC_TERMINAL_ID: $code"

echo "all pt tests passed"
