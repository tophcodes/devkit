// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the go-to-file mod of herdr-powertools.
//
// Which files a query finds, and in what order. Nothing here touches the app, so it runs
// under `node` (match.test.mjs).
//
// A query is words: a file is found when every word matches its path, in any order. A word
// matches best in the file's name in one piece, then in its folders in one piece, then as
// letters in order (in the name, then anywhere). A word with a "/" in it is looked for in the
// whole path. ":12" or ":12:5" at the end is a line, and a column, to go to.

// The most files shown.
export const SHOWN = 50;
// What a letter may follow to count as the start of a word.
const BREAK = "/-_. ";
// What a file opened lately is worth: it wins among equals, never over a better match.
const RECENT = 80;

// What was typed, as { terms: the words in lower case, line, column: from 1, or null }.
export function parse(text) {
  let words = String(text ?? "").trim(), line = null, column = null;
  const at = /^(.*?):(\d+)(?::(\d+))?:?$/.exec(words);
  if (at) { words = at[1]; line = Number(at[2]) || null; column = at[3] && line ? Number(at[3]) || null : null; }
  // A colon typed before its number is not part of the name.
  else words = words.replace(/:+$/, "");
  const terms = words.toLowerCase().split(/\s+/).map((w) => w.replace(/^\.\//, "")).filter(Boolean);
  return { terms, line, column };
}

// The files, ready to be searched: each path in lower case, where its name begins, and all of
// them as one text (`blob`, a path a line; `line`: where each begins in it). `paths` come
// sorted; the index holds `paths` itself, without a copy.
export function index(paths) {
  let blob = paths.join("\n").toLowerCase(), lower = blob.split("\n");
  // A letter whose lower case is another length is fine; one that made a line is not.
  if (lower.length !== paths.length) { lower = paths.map((p) => p.toLowerCase().replace(/\n/g, " ")); blob = lower.join("\n"); }
  const base = new Array(paths.length), line = new Array(paths.length);
  for (let i = 0, at = 0; i < paths.length; i++) {
    base[i] = lower[i].lastIndexOf("/") + 1;
    line[i] = at;
    at += lower[i].length + 1;
  }
  return { paths, lower, base, blob, line };
}

const starts = (s, i, from) => i === from || BREAK.includes(s[i - 1]);

// The letters of `term` in order in `s`, from `from` on: how good (higher for letters close
// together and at the starts of words), or -1. `out` takes where the letters are.
function loose(s, from, term, out) {
  let end = from - 1;
  for (let c = 0; c < term.length; c++) {
    end = s.indexOf(term[c], end + 1);
    if (end < 0) return -1;
  }
  // Back from the last letter: the same letters, as close to it as they come.
  let at = end, words = starts(s, at, from) ? 1 : 0;
  out?.push(at);
  for (let c = term.length - 2; c >= 0; c--) {
    at = s.lastIndexOf(term[c], at - 1);
    if (starts(s, at, from)) words++;
    out?.push(at);
  }
  return 40 - Math.min(end - at + 1 - term.length, 40) + Math.min(words, 6) * 10;
}

// `term` in one piece in `s`, from `from` on: where, at the start of a word when it is at one
// anywhere. -1: nowhere.
function whole(s, from, term) {
  const first = s.indexOf(term, from);
  for (let k = first; k >= 0; k = s.indexOf(term, k + 1)) if (starts(s, k, from)) return k;
  return first;
}

function piece(out, k, n) {
  if (out) for (let i = 0; i < n; i++) out.push(k + i);
}

// How well `term` matches the path `s` (in lower case), whose name begins at `b`. -1: it
// doesn't. `deep`: the term names folders, so the whole path is what it is looked for in.
function score(s, b, term, deep, out) {
  if (!deep) {
    const k = whole(s, b, term);
    if (k >= 0) {
      piece(out, k, term.length);
      const rest = s.length - k - term.length;
      // The whole name, the name without its extension, the start of the name, of a word.
      const how = k !== b ? (starts(s, k, b) ? 150 : 0) : rest === 0 ? 400 : s[k + term.length] === "." ? 350 : 300;
      return 1000 + how - Math.min(s.length - b, 99);
    }
  }
  const k = whole(s, 0, term);
  if (k >= 0) {
    piece(out, k, term.length);
    return 600 + (starts(s, k, 0) ? 100 : 0);
  }
  if (!deep) {
    const v = loose(s, b, term, out);
    if (v >= 0) return 300 + v;
  }
  const v = loose(s, 0, term, out);
  return v < 0 ? -1 : 100 + v;
}

const better = (a, b) => b.v - a.v || a.i - b.i;

// The best `most` files of `ix` for the words `terms`, best first (with no words: the first
// ones), and how many match at all: { rows: [index into ix.paths], total }. `recent`: a Set of
// paths opened lately.
//
// Herdr's script engine is slow, and stops a task that runs long: a loop that looks at every
// path takes four microseconds a path, and its pattern matcher is no faster. Finding a letter
// in a text is the one fast thing (`indexOf`). So the paths are one text, and the longest word
// is looked for there, letter by letter: a line that lacks one of its letters is never looked
// at, and only a line that has them all in order is given its points.
export function rank(ix, terms, most = SHOWN, recent = null) {
  const { paths, lower, base, blob, line } = ix, deep = terms.map((t) => t.includes("/"));
  if (!terms.length) return { rows: paths.slice(0, most).map((_, i) => i), total: paths.length };
  const word = terms.reduce((a, b) => (b.length > a.length ? b : a)), n = paths.length;
  // Where each letter of the word is next. What is asked goes forward only, so an answer holds
  // until it is passed.
  const next = new Array(word.length).fill(-1);
  const find = (c, from) => {
    if (next[c] < from) { const at = blob.indexOf(word[c], from); next[c] = at < 0 ? Infinity : at; }
    return next[c];
  };
  let top = [], floor = -Infinity, total = 0, i = 0;
  while (i < n) {
    let at = find(0, line[i]);
    if (at === Infinity) break;
    while (i + 1 < n && line[i + 1] <= at) i++;
    const s = lower[i], end = line[i] + s.length;
    let c = 1;
    for (; c < word.length; c++) {
      at = find(c, at + 1);
      if (at >= end) break;
    }
    if (c < word.length) {
      // The letter that was missing is not in the lines before its next place either.
      if (at === Infinity) break;
      while (i + 1 < n && line[i + 1] <= at) i++;
      continue;
    }
    let sum = 0;
    for (let t = 0; t < terms.length; t++) {
      const v = score(s, base[i], terms[t], deep[t], null);
      if (v < 0) { sum = -1; break; }
      sum += v;
    }
    if (sum >= 0) {
      total++;
      // Among equals the shorter path, then the first by name.
      const v = (sum + (recent?.has(paths[i]) ? RECENT : 0)) * 1000 - Math.min(s.length, 999);
      if (v > floor) {
        top.push({ i, v });
        // Kept short as it goes: sorting every match of a short word would take too long.
        if (top.length >= most * 2) { top.sort(better); top.length = most; floor = top[most - 1].v; }
      }
    }
    i++;
  }
  top.sort(better);
  if (top.length > most) top.length = most;
  return { rows: top.map((o) => o.i), total };
}

// Which characters of a file's name the words matched: its text as pieces, [{ text, hit }].
export function pieces(ix, i, terms) {
  const path = ix.paths[i], s = ix.lower[i], b = ix.base[i], name = path.slice(b);
  // A letter whose lower case is longer: the places would be off.
  if (!terms.length || s.length !== path.length) return [{ text: name, hit: false }];
  const at = [];
  for (const term of terms) score(s, b, term, term.includes("/"), at);
  const hit = new Set(at.filter((k) => k >= b).map((k) => k - b)), out = [];
  for (let k = 0; k < name.length; k++) {
    const last = out[out.length - 1], is = hit.has(k);
    if (last && last.hit === is) last.text += name[k];
    else out.push({ text: name[k], hit: is });
  }
  return out;
}

// A ripgrep pattern that matches a path holding the letters of `term` in order, ignoring
// case: the remote listing narrows by it. Every character but plain letters and digits is
// escaped.
export const pattern = (term) => Array.from(term, (ch) => /^[a-z0-9]$/i.test(ch) ? ch : `\\x{${ch.codePointAt(0).toString(16)}}`).join(".*");
