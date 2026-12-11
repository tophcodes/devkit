import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, files } from "./patch.js";
import { counts, parse, unified } from "./diff.js";

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "diff-view-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

// Neither the user's jj nor git configuration reaches the throwaway repositories.
const env = { ...process.env, JJ_CONFIG: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const ID = ["--config", "user.name=t", "--config", "user.email=t@t"];

function run(cwd, cmd, ...args) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function diff(props) {
  const c = command(props);
  return run(tmpdir(), c.cmd, ...c.args);
}

const write = (root, files) => { for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text); };

test("a jj repository: every file from the base to the last snapshot, and one file by its path", (t) => {
  const root = fixture(t);
  run(root, "jj", "git", "init", ...ID);
  write(root, { "a.js": "const a = 1;\nconst b = 2;\nconst c = 3;\n", "old.txt": "gone\n", "move.txt": "moved\n", 'we"ird name.txt': "x\n" });
  run(root, "jj", "commit", "-m", "base", ...ID);
  const base = run(root, "jj", "log", "--no-graph", "-r", "@-", "-T", "commit_id").trim();
  write(root, { "a.js": "const a = 1;\nconst b = 20;\nconst c = 3;\n", "new.txt": "fresh\n", 'we"ird name.txt': "y\n" });
  unlinkSync(join(root, "old.txt"));
  renameSync(join(root, "move.txt"), join(root, "moved.txt"));
  // diff-view reads the working copy as of the last snapshot: this takes one.
  run(root, "jj", "status");
  write(root, { "a.js": "written after the snapshot\n" });

  const all = files(diff({ root, from: base }));
  assert.deepEqual(all.map(({ path, from, mark }) => ({ path, from, mark })).sort((x, y) => x.path.localeCompare(y.path)), [
    { path: "a.js", from: null, mark: "M" },
    { path: "moved.txt", from: "move.txt", mark: "R" },
    { path: "new.txt", from: null, mark: "A" },
    { path: "old.txt", from: null, mark: "D" },
    { path: 'we"ird name.txt', from: null, mark: "M" },
  ]);

  const one = files(diff({ root, from: base, path: "a.js" }));
  assert.equal(one.length, 1);
  const parsed = parse(one[0].text);
  assert.deepEqual(counts(parsed), { add: 1, del: 1 });
  assert.deepEqual(unified(parsed).map((r) => [r.kind, r.old ?? null, r.next ?? null, r.text ?? null, r.pair ?? null]), [
    ["hunk", 1, 1, null, null],
    [" ", 1, 1, "const a = 1;", null],
    ["-", 2, null, "const b = 2;", "const b = 20;"],
    ["+", null, 2, "const b = 20;", "const b = 2;"],
    [" ", 3, 3, "const c = 3;", null],
  ]);
  assert.equal(files(diff({ root, from: base, path: 'we"ird name.txt' })).length, 1);
  assert.deepEqual(files(diff({ root, from: base, to: base })), []);
});

test("a git repository: the working tree against a commit, untracked files as added", (t) => {
  const root = fixture(t);
  run(root, "git", "init", "-q");
  write(root, { "a.txt": "one\ntwo\n", ".gitignore": "skip\n" });
  run(root, "git", "add", ".");
  run(root, "git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base");
  const base = run(root, "git", "rev-parse", "HEAD").trim();
  write(root, { "a.txt": "one\n2\n", "untracked file.txt": "new\n", skip: "ignored\n" });

  const all = files(diff({ root, from: base }));
  assert.deepEqual(all.map(({ path, mark }) => ({ path, mark })), [
    { path: "a.txt", mark: "M" },
    { path: "untracked file.txt", mark: "A" },
  ]);
  assert.deepEqual(counts(parse(all[1].text)), { add: 1, del: 0 });
  assert.deepEqual(files(diff({ root, from: base, path: "untracked file.txt" })).map((f) => f.path), ["untracked file.txt"]);
  assert.deepEqual(files(diff({ root, from: base, to: base })), []);
});

test("a file only the header names keeps its path", () => {
  const [f] = files("diff --git a/img.png b/img.png\nnew file mode 100644\nBinary files /dev/null and b/img.png differ\n");
  assert.deepEqual({ path: f.path, mark: f.mark }, { path: "img.png", mark: "A" });
  assert.equal(parse(f.text).binary, true);
});
