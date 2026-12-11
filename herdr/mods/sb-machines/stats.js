// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the parse.js of the machine-stats mod of herdr-powertools.
//
// What each machine is asked, and how its answer becomes numbers. No herdr imports, so it runs
// under `node` (stats.test.mjs).
//
// The answer is { os, host, cpu, ram, disk }: os "linux" or "mac", host the machine's node
// name, and the three loads in percent 0..100, null for what the machine can't tell.

// macOS and Linux: one POSIX sh script, run with one `exec` per machine and poll, printing
// key=value lines. Every read is guarded: an empty or missing value prints nothing for its key
// and the script goes on (shell arithmetic on an empty value would end it, losing every value
// after it). Linux reads /proc/stat twice, a second apart, for the CPU load. macOS reads the
// CPU from iostat (no process walk, unlike `top -l 2`), the memory from vm_stat and sysctl.
export const SH = String.raw`
export PATH="$PATH:/usr/sbin:/sbin"
echo "host=$(uname -n 2>/dev/null)"
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); if ($5 != "") print "disk="$5}'; }
case "$(uname -s 2>/dev/null)" in
Darwin)
  echo os=mac
  iostat -n 0 -c 2 -w 1 2>/dev/null | awk 'END{if (NF >= 3) print "cpu="$1+$2}'
  vm_stat 2>/dev/null | awk -v ps="$(sysctl -n hw.pagesize)" -v mem="$(sysctl -n hw.memsize)" '
    /Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5}
    END{if (mem > 0) printf "ram=%.1f\n", 100*(a+w+c)*ps/mem}'
  if [ -d /System/Volumes/Data ]; then disk /System/Volumes/Data; else disk /; fi
  ;;
*)
  echo os=linux
  cpu() { awk '/^cpu /{printf "%.0f %.0f\n", $2+$3+$4+$5+$6+$7+$8+$9, $5+$6}' /proc/stat 2>/dev/null; }
  s1=$(cpu)
  sleep 1
  s2=$(cpu)
  echo "$s1 $s2" | awk 'NF==4 {dt=$3-$1; di=$4-$2; if (dt>0) printf "cpu=%.1f\n", 100*(dt-di)/dt}'
  awk '/^MemTotal/{t=$2} /^MemAvailable/{a=$2} END{if (t) printf "ram=%.1f\n", 100*(1-a/t)}' /proc/meminfo 2>/dev/null
  disk /
  ;;
esac
`;

export const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const clamp = (v) => (v == null ? null : Math.min(100, Math.max(0, v)));

/** The SH script's answer, or null when it holds no `os=` line (the script did not run). */
export function parseSh(text) {
  const kv = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (!kv.os) return null;
  return {
    os: kv.os, host: kv.host ? kv.host.split(".")[0] : null,
    cpu: clamp(num(kv.cpu)), ram: clamp(num(kv.ram)), disk: clamp(num(kv.disk)),
  };
}

/**
 * What a row shows, rounded as drawn: two reads with the same key look the same, so the
 * collector publishes (and every mod redraws) only when this changes.
 */
export function shownKey(s) {
  if (!s) return "";
  const r = (v) => (v == null ? "" : Math.round(v));
  return [s.os, s.host, r(s.cpu), r(s.ram), r(s.disk), s.error ? 1 : 0].join("|");
}

/** The wait before the next read: `interval` after a success, doubling per failure up to `max`. */
export const nextDelay = (fails, interval, max) => (fails ? Math.min(max, interval * 2 ** fails) : interval);
