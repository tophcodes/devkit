import test from "node:test";
import assert from "node:assert/strict";
import { first, key, recent, remember } from "./recent.js";

test("a repository is keyed by its machine and its root", () => {
  assert.equal(key("/r", null), "\n/r");
  assert.equal(key("/r", "fram"), "fram\n/r");
  assert.notEqual(key("/r", "fram"), key("/r", null));
});

test("an opened file is the newest of its repository, once", () => {
  const p = key("/r", null);
  let all = remember(null, p, "a");
  all = remember(all, p, "b");
  all = remember(all, p, "a");
  assert.deepEqual(recent(all, p), ["a", "b"]);
  assert.deepEqual(recent(all, key("/r", "fram")), []);
});

test("a repository keeps twelve files and the map forty repositories", () => {
  let all = null;
  for (let i = 0; i < 20; i++) all = remember(all, "p", `f${i}`);
  assert.equal(recent(all, "p").length, 12);
  assert.equal(recent(all, "p")[0], "f19");
  for (let i = 0; i < 45; i++) all = remember(all, `q${i}`, "x");
  assert.equal(Object.keys(all).length, 40);
  assert.deepEqual(recent(all, "p"), []);
  assert.deepEqual(recent(all, "q44"), ["x"]);
});

test("an empty query lists the recent files first, then the rest", () => {
  assert.deepEqual(first(["a", "b", "c"], ["c", "gone"], false, 50), ["c", "a", "b"]);
  assert.deepEqual(first(["a", "b", "c"], ["c", "gone"], true, 50), ["c", "gone", "a", "b"]);
  assert.deepEqual(first(["a", "b", "c"], ["c"], false, 2), ["c", "a"]);
});

test("stored values that are no paths are ignored", () => {
  assert.deepEqual(recent({ p: ["a", 3, null] }, "p"), ["a"]);
  assert.deepEqual(recent({ p: "a" }, "p"), []);
  assert.deepEqual(recent([], "p"), []);
});
