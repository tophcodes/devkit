import test from "node:test";
import assert from "node:assert/strict";
import { commitRow, diffProps, segments, storeDir, onScreen, holds, laneColor } from "./rows.js";
import { TOP, MID, BOTTOM } from "./lanes.js";

const row = (over = {}) => ({
  change: "kqyvokmr", changePrefix: "k", commit: "1a1c2415aa", hash: "1a1c2415", parents: ["7b744747bb"],
  desc: "feat: history", bookmarks: [], workingCopies: [], current: false, time: "3 minutes ago", ...over,
});

test("a row splits the change id at its shortest prefix", () => {
  const r = commitRow(row());
  assert.equal(r.prefix, "k");
  assert.equal(r.rest, "qyvokmr");
  assert.equal(r.desc, "feat: history");
});

test("an empty description shows as null", () => {
  assert.equal(commitRow(row({ desc: "" })).desc, null);
});

test("working copies come first as <name>@, then local and remote bookmarks", () => {
  const r = commitRow(row({ workingCopies: ["default", "retire-nomad"], bookmarks: ["main", "main@origin"] }));
  assert.deepEqual(r.tags, [
    { text: "default@", kind: "workspace" },
    { text: "retire-nomad@", kind: "workspace" },
    { text: "main", kind: "bookmark" },
    { text: "main@origin", kind: "remote" },
  ]);
});

test("a click diffs the commit against its first parent", () => {
  const repo = { root: "/w/ws", on: "fram" };
  assert.deepEqual(diffProps(row({ parents: ["p1", "p2"] }), repo),
    { on: "fram", root: "/w/ws", from: "p1", to: "1a1c2415aa", path: null, title: "kqyvokmr feat: history" });
  assert.equal(diffProps(row({ desc: "" }), repo).title, "kqyvokmr (no description)");
});

test("the root commit opens no diff", () => {
  assert.equal(diffProps(row({ parents: [] }), { root: "/r", on: null }), null);
});

test("segments place lane centres and the row's top, middle and bottom", () => {
  assert.deepEqual(segments([[0, TOP, 1, MID, 2], [1, MID, 1, BOTTOM, 0]], 12, 40),
    [[6, 0, 18, 20, 2], [18, 20, 18, 40, 0]]);
});

test("lane colours cycle through theme names", () => {
  assert.equal(laneColor(0), "ansi4");
  assert.equal(laneColor(6), "ansi4");
});

test("the store of the default workspace is its own .jj/repo", () => {
  assert.equal(storeDir("/r", null), "/r/.jj/repo");
});

test("a secondary workspace's store resolves relative to its .jj folder", () => {
  assert.equal(storeDir("/home/t/sessions/s/ws", "../../../../code/devkit/.jj/repo\n"), "/home/t/code/devkit/.jj/repo");
  assert.equal(storeDir("/a/ws", "/b/main/.jj/repo"), "/b/main/.jj/repo");
});

test("on screen follows each stack's active child and stops at hidden nodes", () => {
  const block = (mod) => ({ type: "block", content: { mod } });
  const tree = (active, hidden = false) => ({ type: "row", children: [
    { type: "stack", id: "tabs", active, hidden, children: [{ id: "files", ...block("cockpit-files") }, { id: "history", ...block("jj-history") }] },
  ] });
  assert.equal(onScreen(tree("history"), "jj-history"), true);
  assert.equal(onScreen(tree("files"), "jj-history"), false);
  assert.equal(onScreen(tree("history", true), "jj-history"), false);
  assert.equal(onScreen(tree(undefined), "jj-history"), false);
  assert.equal(onScreen(null, "jj-history"), false);
  assert.equal(holds(tree("files"), "jj-history"), true);
  assert.equal(holds(tree("files"), "change-board"), false);
});
