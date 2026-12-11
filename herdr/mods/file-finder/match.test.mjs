import test from "node:test";
import assert from "node:assert/strict";
import { index, parse, pattern, pieces, rank } from "./match.js";

const PATHS = [
  "README.md",
  "herdr/README.md",
  "herdr/mods/explorer/main.js",
  "herdr/mods/explorer/vcs.js",
  "openspec/changes/file-finder/specs/file-finder/spec.md",
  "openspec/changes/workbench-cockpit-board/design.md",
  "openspec/changes/workbench-cockpit-board/specs/change-board/spec.md",
  "openspec/changes/workbench-cockpit-board/tasks.md",
  "openspec/specs/board/notes.md",
  "src/board.js",
  "src/keyboard/main.js",
].sort();

const found = (query, recent = null) => {
  const ix = index(PATHS), { rows } = rank(ix, parse(query).terms, 50, recent);
  return rows.map((i) => PATHS[i]);
};

test("a query is words, with a line and a column at its end", () => {
  assert.deepEqual(parse("  Spec  Board "), { terms: ["spec", "board"], line: null, column: null });
  assert.deepEqual(parse("main.js:12"), { terms: ["main.js"], line: 12, column: null });
  assert.deepEqual(parse("main.js:12:5"), { terms: ["main.js"], line: 12, column: 5 });
  assert.deepEqual(parse("main.js:"), { terms: ["main.js"], line: null, column: null });
  assert.deepEqual(parse("./src/board.js"), { terms: ["src/board.js"], line: null, column: null });
});

test("words match in any order, each as letters in order", () => {
  assert.deepEqual(found("spec board"), found("board spec"));
  assert.ok(found("spec board").slice(0, 3).includes("openspec/changes/workbench-cockpit-board/specs/change-board/spec.md"));
  assert.deepEqual(found("vcjs"), ["herdr/mods/explorer/vcs.js"]);
  assert.deepEqual(found("nothing-like-this"), []);
});

test("a match in the file name ranks above one in its folders", () => {
  const rows = found("board");
  assert.equal(rows[0], "src/board.js");
  assert.ok(rows.indexOf("src/board.js") < rows.indexOf("openspec/specs/board/notes.md"));
  assert.ok(rows.indexOf("src/keyboard/main.js") > rows.indexOf("src/board.js"));
});

test("a word with a slash is looked for in the whole path", () => {
  assert.deepEqual(found("explorer/main"), ["herdr/mods/explorer/main.js"]);
});

test("a file opened lately wins among equals only", () => {
  assert.equal(found("readme")[0], "README.md");
  assert.equal(found("readme", new Set(["herdr/README.md"]))[0], "herdr/README.md");
  assert.equal(found("board", new Set(["openspec/specs/board/notes.md"]))[0], "src/board.js");
});

test("with no words the files come in their order", () => {
  assert.deepEqual(found(""), PATHS);
});

test("the matched letters of the name are marked", () => {
  const ix = index(PATHS), i = PATHS.indexOf("src/board.js");
  assert.deepEqual(pieces(ix, i, ["board"]), [{ text: "board", hit: true }, { text: ".js", hit: false }]);
});

test("the ripgrep pattern holds the letters in order, the rest escaped", () => {
  assert.equal(pattern("ab"), "a.*b");
  assert.equal(pattern("a.b"), "a.*\\x{2e}.*b");
});
