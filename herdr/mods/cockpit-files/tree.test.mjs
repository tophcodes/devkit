import test from "node:test";
import assert from "node:assert/strict";
import { baseOf, flatten } from "./tree.js";

test("the base of a repository comes from its herdr.bases entry", () => {
  const label = "/home/a/repo=abc:/home/a/other=def,123:/x=y=z";
  assert.equal(baseOf(label, "/home/a/repo"), "abc");
  assert.equal(baseOf(label, "/home/a/other"), "def");
  assert.equal(baseOf(label, "/x=y"), "z");
  assert.equal(baseOf(label, "/home/a"), null);
  assert.equal(baseOf(null, "/home/a/repo"), null);
});

test("the tree marks changed files and their folders, and keeps deleted files", () => {
  const entries = new Map([
    ["", [{ name: "src", dir: true }, { name: "README.md", dir: false }, { name: "docs", dir: true }]],
    ["src", [{ name: "b.js", dir: false }, { name: "a.js", dir: false }]],
  ]);
  const changes = new Map([["src/a.js", "M"], ["src/gone.js", "D"], ["docs/new.md", "A"], ["old/x.txt", "D"]]);
  const rows = flatten({ entries, open: new Set(["src"]), changes });
  assert.deepEqual(rows.map((r) => [r.path, r.depth, r.kind]), [
    ["docs", 0, "A"],
    ["old", 0, "D"],
    ["src", 0, "M"],
    ["src/a.js", 1, "M"],
    ["src/b.js", 1, null],
    ["src/gone.js", 1, "D"],
    ["README.md", 0, null],
  ]);
  assert.equal(flatten({ entries, open: new Set(), changes, max: 2 }).length, 2);
});
