// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Stefano Ginella
// Modified copy of herdr-powertools' git-diff `wrap.test.mjs`
// (https://github.com/stefanoginella/herdr-powertools): it keeps the tests of wrap.js, diff.js
// and syntax.js, and drops those of the git-diff pane.
//
// Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
// except in compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to
// in writing, software distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License
// for the specific language governing permissions and limitations under the License.

import assert from "node:assert/strict";
import test from "node:test";
import { appendRow, clipPieces, logicalRow, wrapEnds } from "./wrap.js";
import { showLine, widest, words } from "./diff.js";
import { colorPieces, language, spans } from "./syntax.js";

function parts(text, columns) {
  const ends = wrapEnds(text, columns);
  return ends ? ends.map((end, i) => text.slice(ends[i - 1] ?? 0, end)) : [text];
}

test("wraps at a nearby space or inside a long token without dropping indentation or spaces", () => {
  assert.deepEqual(parts("  alpha beta gamma", 9), ["  alpha ", "beta ", "gamma"]);
  assert.deepEqual(parts("abcdefghij", 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(parts(showLine("\tabcd"), 5), ["    ", "abcd"]);
  assert.deepEqual(parts("fits", 4), ["fits"]);
});

test("fits wide text without splitting accents, emoji sequences or surrogate pairs", () => {
  assert.deepEqual(parts("ab你好cd", 4), ["ab你", "好cd"]);
  assert.deepEqual(parts("a👩🏽‍💻b🇮🇹c", 2), ["a", "👩🏽‍💻", "b", "🇮🇹", "c"]);
  assert.deepEqual(parts("ae\u0301b", 2), ["ae\u0301", "b"]);
});

test("the horizontal extent includes full-width text and expanded tabs, and counts a joined glyph once", () => {
  const width = (...texts) => widest({ hunks: [{ lines: texts.map(s => ({ text: showLine(s) })) }] });
  assert.equal(width("12345", "你好世界"), 8);
  assert.equal(width("e\u0301👩🏽‍💻", "\t!"), 5);
  assert.equal(width("👩🏽‍💻"), 2);
});

test("word and syntax highlights keep the same glyphs and width as the unstyled diff", () => {
  const before = "👩‍💻".repeat(30), after = "👨‍💻".repeat(30);
  for (const [line, other] of [[before, after], [after, before]]) {
    const pieces = colorPieces(line, words(line, other), []);
    assert.equal(pieces.map(p => p.text).join(""), line);
    assert.ok(pieces.every(p => p.marked));
    const width = text => widest({ hunks: [{ lines: [{ text }] }] });
    assert.equal(pieces.reduce((sum, p) => sum + width(p.text), 0), width(line));
  }
  // The accent changes and the keyword's color ends between the base and its accent.
  const line = "const\u0301 = 1";
  const pieces = colorPieces(line, words(line, "const\u0300 = 1"), spans(line, language("sample.js")));
  assert.deepEqual(pieces.filter(p => p.marked), [{ text: "t\u0301", tone: "keyword", marked: true }]);
});

test("split rows stay aligned and each continuation maps back to its logical row", () => {
  const plan = { starts: [0], ends: [] };
  appendRow(plan, { kind: "hunk" }, true, 4);
  appendRow(plan, { left: { text: "abcdefghij" }, right: { text: "12345" } }, true, 4);
  appendRow(plan, { left: null, right: { text: "x" } }, true, 4);
  assert.deepEqual(plan, { starts: [0, 1, 4, 5], ends: [null, [[4, 8, 10], [4, 5]], null] });
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => logicalRow(plan.starts, i)), [0, 1, 1, 1, 2]);
});

test("clips styled pieces at visual breaks without changing their marks", () => {
  const pieces = [{ text: "let ", tone: "keyword" }, { text: "someLongName", marked: true }, { text: " = 2" }];
  assert.deepEqual(clipPieces(pieces, 0, 8), [{ text: "let ", tone: "keyword" }, { text: "some", marked: true }]);
  assert.deepEqual(clipPieces(pieces, 8, 18), [{ text: "LongName", marked: true }, { text: " =" }]);
});
