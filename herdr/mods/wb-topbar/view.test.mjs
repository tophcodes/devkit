import test from "node:test";
import assert from "node:assert/strict";
import { wantedView, stackActive, viewOf } from "./view.js";

test("an override wins over the openspec default", () => {
  assert.equal(wantedView({ s1: "agent" }, "s1", true), "agent");
  assert.equal(wantedView({ s1: "board" }, "s1", false), "board");
});

test("without an override, openspec/ decides", () => {
  assert.equal(wantedView({ s2: "agent" }, "s1", true), "board");
  assert.equal(wantedView({}, "s1", false), "agent");
  assert.equal(wantedView(null, "s1", undefined), null);
});

test("an unknown override value falls back to the default", () => {
  assert.equal(wantedView({ s1: "cockpit" }, "s1", true), "board");
});

test("the stack's shown child comes from the tree", () => {
  const tree = { id: "root", type: "row", children: [{ id: "work", type: "column", children: [
    { id: "center", type: "stack", active: "board", children: [{ id: "cockpit" }, { id: "board" }] }] }] };
  assert.equal(stackActive(tree, "center"), "board");
  delete tree.children[0].children[0].active;
  assert.equal(stackActive(tree, "center"), "cockpit");
  assert.equal(stackActive(tree, "nope"), null);
  assert.equal(viewOf("cockpit"), "agent");
  assert.equal(viewOf("other"), null);
});
