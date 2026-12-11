import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, read } from "./list.js";

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "file-finder-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function files(root, names) {
  for (const name of names) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), "");
  }
}

// Runs the listing in `cwd` the way exec does: the program and its arguments, no shell between.
function list(cwd, terms, options) {
  const { cmd, args } = command(terms, options);
  const res = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  return read(res.stdout, options?.most);
}

const run = (cwd, cmd, ...args) => assert.equal(spawnSync(cmd, args, { cwd }).status, 0, `${cmd} ${args.join(" ")}`);

test("a plain folder lists its own files, dotfiles too", (t) => {
  const root = fixture(t);
  files(root, [".env", "b.txt", "a/c.txt"]);
  assert.deepEqual(list(root), { root, paths: [".env", "a/c.txt", "b.txt"], cut: false });
});

test("a git repository lists from its root, without .git and ignored files", (t) => {
  const root = fixture(t);
  run(root, "git", "init", "-q");
  files(root, [".gitignore", "src/main.js", "out/x.js"]);
  writeFileSync(join(root, ".gitignore"), "out/\n");
  assert.deepEqual(list(join(root, "src")), { root, paths: [".gitignore", "src/main.js"], cut: false });
});

test("a jj workspace without .git lists from its jj root, without .jj and ignored files", (t) => {
  const repo = join(fixture(t), "repo");
  mkdirSync(repo);
  run(repo, "jj", "git", "init", "--no-colocate", "--config", "user.name=t", "--config", "user.email=t@t");
  const ws = join(repo, "..", "ws");
  run(repo, "jj", "workspace", "add", "--config", "user.name=t", "--config", "user.email=t@t", ws);
  files(ws, [".gitignore", "src/main.js", "target/x.o"]);
  writeFileSync(join(ws, ".gitignore"), "target/\n");
  assert.deepEqual(list(join(ws, "src")), { root: ws, paths: [".gitignore", "src/main.js"], cut: false });
});

test("words narrow the list on the machine that lists it", (t) => {
  const root = fixture(t);
  files(root, ["openspec/board/spec.md", "src/board.js", "src/main.js", "a.b"]);
  assert.deepEqual(list(root, ["spec", "board"]).paths, ["openspec/board/spec.md"]);
  assert.deepEqual(list(root, ["a.b"]).paths, ["a.b"]);
  assert.deepEqual(list(root, ["$(touch x)"]).paths, []);
});

test("a listing past its files or its bytes is cut", (t) => {
  const root = fixture(t);
  files(root, ["a.txt", "b.txt", "c.txt"]);
  assert.deepEqual(list(root, [], { most: 2 }), { root, paths: ["a.txt", "b.txt"], cut: true });
  assert.deepEqual(list(root, [], { bytes: root.length + 8 }), { root, paths: ["a.txt"], cut: true });
});
