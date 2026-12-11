// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Stefano Ginella
// Modified copy of herdr-powertools' git-diff `diff.js`
// (https://github.com/stefanoginella/herdr-powertools): it keeps the parser, the unified rows
// and the word marks, and drops the side-by-side rows, gap expansion and hunk staging.
//
// Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
// except in compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to
// in writing, software distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License
// for the specific language governing permissions and limitations under the License.
//
// What a diff from git or `jj diff --git` says about one file, as rows drawn one under the
// other, with the words that changed inside a changed line.
//
// Nothing here touches the app, so it runs under `node` (diff.test.mjs).

import { widen } from "./wrap.js";

// The most lines of one file's diff that are kept, and the longest line.
export const MOST = 6000, LONG = 2000;

// Text draws a tab as nothing: each is padded to the next 4-column stop.
export const untab = (text) => (text.includes("\t") ? text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4)) : text);
export const showLine = (text) => untab(text.length > LONG ? `${text.slice(0, LONG)}…` : text);

// A file's diff as git prints it: { hunks, binary, cut, conflict }. A hunk is { old, next (the
// line numbers it starts at), note (what git says after the @@), lines: [{ kind: " " | "+" |
// "-", text }] }. `cut`: the diff was longer than MOST lines.
export function parse(text) {
  const out = { hunks: [], binary: false, cut: false, conflict: false };
  let hunk = null, count = 0;
  for (const line of text.split("\n")) {
    // A file with Windows line ends: the \r is not something to show.
    const raw = line.endsWith("\r") ? line.slice(0, -1) : line;
    // A file in conflict is compared with both sides at once: not a diff this can draw.
    if (raw.startsWith("@@@")) { out.conflict = true; continue; }
    if (raw.startsWith("@@")) {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(raw);
      if (!m) continue;
      hunk = { old: Number(m[1]), oldCount: Number(m[2] ?? 1), next: Number(m[3]), nextCount: Number(m[4] ?? 1), note: m[5], lines: [] };
      out.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (raw.startsWith("Binary files ") || raw.startsWith("GIT binary patch")) out.binary = true;
      continue;
    }
    const kind = raw[0];
    if (kind !== " " && kind !== "+" && kind !== "-") continue;
    if (++count > MOST) { out.cut = true; break; }
    hunk.lines.push({ kind, text: showLine(raw.slice(1)) });
  }
  return out;
}

// How many lines a parsed diff adds and removes: { add, del }.
export function counts(d) {
  let add = 0, del = 0;
  for (const h of d.hunks ?? []) for (const l of h.lines) { if (l.kind === "+") add++; else if (l.kind === "-") del++; }
  return { add, del };
}

// The lines of a hunk in groups: runs of unchanged lines, and changes as the lines taken out
// with the lines put in their place.
function groups(hunk) {
  const out = [];
  let old = hunk.old, next = hunk.next, i = 0;
  const lines = hunk.lines;
  while (i < lines.length) {
    if (lines[i].kind === " ") {
      out.push({ same: { text: lines[i].text, old: old++, next: next++ } });
      i++;
      continue;
    }
    const del = [], add = [];
    while (i < lines.length && lines[i].kind === "-") del.push({ text: lines[i++].text, n: old++ });
    while (i < lines.length && lines[i].kind === "+") add.push({ text: lines[i++].text, n: next++ });
    out.push({ del, add });
  }
  return out;
}

// Rows, one under the other: hunk headers { kind: "hunk", hunk, old, next, note }, and lines
// { kind: " " | "+" | "-", old?, next?, text, pair? }. `pair` is the text of the line this one
// replaced or was replaced by: what words() compares it with.
export function unified(d) {
  const rows = [];
  d.hunks.forEach((hunk, i) => {
    rows.push({ kind: "hunk", hunk: i, old: hunk.old, next: hunk.next, note: hunk.note });
    for (const g of groups(hunk)) {
      if (g.same) { rows.push({ kind: " ", ...g.same }); continue; }
      g.del.forEach((l, k) => rows.push({ kind: "-", old: l.n, text: l.text, pair: g.add[k]?.text ?? null }));
      g.add.forEach((l, k) => rows.push({ kind: "+", next: l.n, text: l.text, pair: g.del[k]?.text ?? null }));
    }
  });
  return rows;
}

// The longest displayed line, in monospace cells.
export function widest(d) {
  let n = 0;
  for (const h of d.hunks) for (const l of h.lines) n = widen(n, l.text);
  return n;
}

// A line as words, the space between them, and every other character by itself (a whole
// one: `u` keeps the two halves of an emoji together).
const tokens = (text) => text.match(/[A-Za-z0-9_]+|\s+|[^A-Za-z0-9_\s]/gu) ?? [];
// Longer lines than this are not compared word by word: the table below is the square of it.
const WORDS = 300;

// Which parts of `text` are not in `other`: [[start, end]], or null when the two lines have
// too little in common for that to say anything (then the whole line changed).
export function words(text, other) {
  if (other === null || other === undefined || text === other) return null;
  const a = tokens(text), b = tokens(other);
  if (!a.length || !b.length || a.length > WORDS || b.length > WORDS) return null;
  // The longest run of tokens both lines have, in order.
  const w = b.length + 1, table = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * w + j] = a[i] === b[j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
    }
  }
  const out = [];
  let i = 0, j = 0, at = 0, kept = 0, total = 0;
  const mark = (from, to) => {
    const last = out[out.length - 1];
    if (last && last[1] === from) last[1] = to; else out.push([from, to]);
  };
  while (i < a.length) {
    const len = a[i].length, blank = !a[i].trim();
    if (j < b.length && a[i] === b[j]) { if (!blank) { kept += len; total += len; } i++; j++; }
    else if (j < b.length && table[i * w + j + 1] >= table[(i + 1) * w + j]) { j++; continue; }
    else { mark(at, at + len); if (!blank) total += len; i++; }
    at += len;
  }
  // Too little in common: the marks would be most of the line, and say nothing.
  if (!total || kept / total < 0.3) return null;
  return out;
}
