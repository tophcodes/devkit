import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blobUrl, filesetOf, githubTarget, menuHeight, menuItems, parseRef, refArgs, refName } from "./menu.js";

const labels = (items) => items.map((it) => (it.separator ? "---" : it.label));
const disabled = (items) => items.filter((it) => it.disabled).map((it) => it.id);

test("a file's menu, in order", () => {
  const items = menuItems({ dir: false, kind: "M", machine: null, github: { url: "https://x" } });
  assert.deepEqual(labels(items), ["Open in helix", "Open in helix pane", "Open in default app", "---", "View diff", "View diff in helix", "---",
    "Show in folder", "Copy path", "Show on GitHub"]);
  assert.deepEqual(disabled(items), []);
  assert.equal(menuHeight(items), 12 + 8 * 32 + 2 * 11);
});

test("an unchanged file greys out both diffs", () => {
  const items = menuItems({ dir: false, kind: null, machine: null, github: { url: "https://x" } });
  assert.deepEqual(disabled(items), ["diff", "diff-helix"]);
  assert.equal(items.find((it) => it.id === "diff").tooltip, "Unchanged since the session's base");
});

test("a file on another machine cannot be shown in a folder", () => {
  const items = menuItems({ dir: false, kind: "A", machine: "fram", github: { reason: "r" } });
  assert.deepEqual(disabled(items), ["show", "github"]);
  assert.equal(items.find((it) => it.id === "show").tooltip, "On fram");
  assert.equal(items.find((it) => it.id === "github").tooltip, "r");
});

test("a deleted file only offers its diffs, its path and GitHub", () => {
  const items = menuItems({ dir: false, kind: "D", machine: null, github: { url: "https://x" } });
  assert.deepEqual(disabled(items), ["open-helix", "open-helix-pane", "open-default", "show"]);
});

test("a folder's menu has Show in folder and Copy path", () => {
  assert.deepEqual(labels(menuItems({ dir: true, kind: "M", machine: null })), ["Show in folder", "Copy path"]);
  assert.deepEqual(disabled(menuItems({ dir: true, kind: null, machine: "fram" })), ["show"]);
});

test("GitHub links name the bookmark, else the commit, and encode the path", () => {
  assert.equal(refName({ commit: "abc1234", bookmarks: ["wb-integrate", "main"] }), "wb-integrate");
  assert.equal(refName({ commit: "abc1234", bookmarks: [] }), "abc1234");
  assert.equal(blobUrl("https://github.com/o/r", "feat/x", "docs/a b#1.md"), "https://github.com/o/r/blob/feat/x/docs/a%20b%231.md");
});

test("githubTarget greys the entry out with the reason", () => {
  const ref = { commit: "abc1234", bookmarks: ["main"], present: true };
  assert.deepEqual(githubTarget("https://github.com/o/r", ref, "a.md"), { url: "https://github.com/o/r/blob/main/a.md" });
  assert.match(githubTarget(undefined, ref, "a.md").reason, /Looking up/);
  assert.match(githubTarget(null, ref, "a.md").reason, /no GitHub remote/);
  assert.match(githubTarget("https://github.com/o/r", null, "a.md").reason, /No commit/);
  assert.match(githubTarget("https://github.com/o/r", { ...ref, present: false }, "a.md").reason, /Not on the remote yet/);
});

test("parseRef reads the script's lines", () => {
  const id = "0123456789abcdef0123456789abcdef01234567";
  assert.deepEqual(parseRef(`${id}\tmain wb\npresent\n`), { commit: id, bookmarks: ["main", "wb"], present: true });
  assert.deepEqual(parseRef(`${id}\t\n`), { commit: id, bookmarks: [], present: false });
  assert.equal(parseRef(""), null);
});

test("filesetOf quotes the path", () => {
  assert.equal(filesetOf('a "b"\\c'), 'root-file:"a \\"b\\"\\\\c"');
});

const env = {
  ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t",
  JJ_USER: "t", JJ_EMAIL: "t@t", JJ_CONFIG: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null",
};
const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const refOf = (root, path) => parseRef(sh(root, "sh", ...refArgs(root, path)));

// An origin with one commit on main holding "old file.md", and the work dir made by `clone`.
function fixture(clone) {
  const dir = mkdtempSync(join(tmpdir(), "wb-ref-"));
  const origin = join(dir, "origin"), work = join(dir, "work");
  sh(dir, "git", "init", "-q", "-b", "main", origin);
  writeFileSync(join(origin, "old file.md"), "x\n");
  sh(origin, "git", "add", ".");
  sh(origin, "git", "commit", "-q", "-m", "one");
  clone(origin, work, dir);
  writeFileSync(join(work, "new.md"), "y\n");
  return { dir, work, head: sh(origin, "git", "rev-parse", "HEAD").trim() };
}

test("in a git clone the ref is the upstream's fork point; an unpushed file is not present", () => {
  const f = fixture((origin, work, dir) => sh(dir, "git", "clone", "-q", origin, work));
  try {
    sh(f.work, "git", "add", ".");
    sh(f.work, "git", "commit", "-q", "-m", "two");
    assert.deepEqual(refOf(f.work, "old file.md"), { commit: f.head, bookmarks: ["main"], present: true });
    assert.equal(refOf(f.work, "new.md").present, false);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("in a jj clone the ref is the newest commit of ::@ on origin", () => {
  const f = fixture((origin, work, dir) => sh(dir, "jj", "git", "clone", "--colocate", origin, work));
  try {
    sh(f.work, "jj", "commit", "-m", "two");
    assert.deepEqual(refOf(f.work, "old file.md"), { commit: f.head, bookmarks: ["main"], present: true });
    assert.equal(refOf(f.work, "new.md").present, false);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("a repository without a remote has no ref", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-ref-"));
  try {
    sh(dir, "git", "init", "-q", "-b", "main", ".");
    writeFileSync(join(dir, "a.md"), "x\n");
    sh(dir, "git", "add", ".");
    sh(dir, "git", "commit", "-q", "-m", "one");
    assert.equal(refOf(dir, "a.md"), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
