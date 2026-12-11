// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the go-to-file mod of herdr-powertools.
//
// The command that lists a repository's files, and how its output reads. Nothing here
// touches the app, so it runs under `node` (list.test.mjs). The caller runs the command with
// `exec(command.cmd, command.args, { cwd: folder, on: machine })`, so the listing and any
// narrowing happen on the space's machine.

import { pattern } from "./match.js";

// The most files listed, and the most bytes the listing may print.
export const MOST = 20000, BYTES = 4000000;

// The root is the jj root, else the git root, else the folder the command runs in. It is
// printed on the first line, then the files under it, sorted, then an empty line: an output
// without that empty line was cut short. Ripgrep lists dotfiles too, leaves out .git and .jj,
// and honours .gitignore, in a jj workspace without .git too.
//   $1: the most lines, $2: the most bytes. The rest: patterns a path must each match
//   (match.pattern()). A typed word is only ever one of these arguments, never part of this text.
// 127: there is no ripgrep.
const LIST = `command -v rg >/dev/null 2>&1 || exit 127
n=$1; c=$2; shift 2
root=$(jj root --ignore-working-copy 2>/dev/null) || root=$(git rev-parse --show-toplevel 2>/dev/null) || root=$PWD
cd "$root" || exit 1
narrow() { if [ $# -eq 0 ]; then cat; else p=$1; shift; rg --ignore-case --no-line-number --color never --regexp "$p" - | narrow "$@"; fi; }
{ printf '%s\\n' "$root"; rg --files --hidden --glob '!.git' --glob '!.jj' 2>/dev/null | narrow "$@" | LC_ALL=C sort | head -n "$n"; echo; } | head -c "$c"`;

/** The listing as `{ cmd, args }`: the files matching every one of `terms` (all files with
 *  none), at most `most` of them in at most `bytes` bytes. */
export function command(terms = [], { most = MOST, bytes = BYTES } = {}) {
  return { cmd: "sh", args: ["-c", LIST, "file-finder", String(most + 1), String(bytes), ...terms.map(pattern)] };
}

/** What the listing printed, as `{ root, paths, cut }`. `cut`: there are more files than
 *  `most`, or the output ran past its bytes. */
export function read(out, most = MOST) {
  const first = out.indexOf("\n");
  if (first < 0) return { root: null, paths: [], cut: true };
  let body = out.slice(first + 1), cut = false;
  // Without the empty line at its end the output was cut short: the last line may be half a name.
  if (!out.endsWith("\n\n")) { body = body.slice(0, body.lastIndexOf("\n") + 1); cut = true; }
  const paths = body.split("\n").filter(Boolean);
  if (paths.length > most) { paths.length = most; cut = true; }
  return { root: out.slice(0, first), paths, cut };
}
