import test from "node:test";
import assert from "node:assert/strict";
import { popupsOf, popupsToOpen } from "./popups.js";

const terms = [
  { address: "t1", state: "live", labels: { "herdr.space": "sp1" } },
  { address: "t7", state: "live", labels: { "pt.space": "sp1", "pt.title": "Review XYZ" } },
  { address: "t8", state: "live", labels: { "pt.space": "sp1" } },
  { address: "t9", state: "finished", labels: { "pt.space": "sp1", "pt.title": "done" } },
  { address: "t10", state: "live", labels: { "pt.space": "sp2", "pt.title": "other" } },
  { address: "fram/t3", state: "live", labels: { "pt.space": "sp1", "pt.title": "on fram" } },
  { address: "t11", state: "live", labels: null },
];

test("a space's popups: its machine's live terminals labelled with its id, titled", () => {
  assert.deepEqual(popupsOf({ id: "sp1", machine: null }, terms), [
    { address: "t7", title: "Review XYZ" },
    { address: "t8", title: "t8" },
  ]);
  assert.deepEqual(popupsOf({ id: "fram/sp1", machine: "fram" }, terms), [{ address: "fram/t3", title: "on fram" }]);
  assert.deepEqual(popupsOf({ id: "sp3", machine: null }, terms), []);
});

test("the shown space's popups open once; ended ones leave the opened list", () => {
  const sp = [{ id: "sp2", active: false }, { id: "sp1", active: true }];
  const first = popupsToOpen(sp, terms, ["t9", "t8"]);
  assert.deepEqual(first.due, [{ address: "t7", title: "Review XYZ" }]);
  assert.deepEqual(first.kept, ["t8"]);
  assert.deepEqual(popupsToOpen(sp, terms, ["t7", "t8"]).due, []);
});

test("nothing opens for a space that is not shown", () => {
  const sp = [{ id: "sp1", active: false }, { id: "sp2", active: false }];
  assert.deepEqual(popupsToOpen(sp, terms, []).due, []);
});
