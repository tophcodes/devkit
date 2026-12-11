import test from "node:test";
import assert from "node:assert/strict";
import { LABEL, focusedAgent, contextPercent, model, panelToggle } from "./context.js";

const agents = [{ address: "t1" }, { address: "fram/t2" }];

test("the focused terminal is the agent when it is one", () => {
  assert.equal(focusedAgent({ terminal: "fram/t2", agent: "t1" }, agents), "fram/t2");
});

test("switching agents follows the focus", () => {
  assert.equal(focusedAgent({ terminal: "t1" }, agents), "t1");
  assert.equal(focusedAgent({ terminal: "fram/t2" }, agents), "fram/t2");
});

test("a focused shell hides the segment", () => {
  assert.equal(focusedAgent({ terminal: "t9", agent: "t1" }, agents), null);
  assert.equal(focusedAgent(null, agents), null);
});

test("a focused mod pane falls back to the agent block's agent", () => {
  assert.equal(focusedAgent({ terminal: null, agent: "t1" }, agents), "t1");
});

test("contextPercent reads the label", () => {
  const terms = [{ address: "t1", labels: { [LABEL]: "42.5" } }, { address: "t2", labels: {} }];
  assert.equal(contextPercent(terms, "t1"), 42.5);
  assert.equal(contextPercent(terms, "t2"), null);
  assert.equal(contextPercent(terms, "t3"), null);
});

test("the model label gives the display name and the id", () => {
  const ts = [{ address: "t1", labels: { "claude.model": '{"display_name":"Opus 5.5","id":"claude-opus-5-5"}' } }];
  assert.deepEqual(model(ts, "t1"), { name: "Opus 5.5", id: "claude-opus-5-5" });
});

test("a plain model label is the name alone, a missing one is none", () => {
  assert.deepEqual(model([{ address: "t1", labels: { "claude.model": "Opus 5.5" } }], "t1"), { name: "Opus 5.5", id: null });
  assert.equal(model([{ address: "t1", labels: {} }], "t1"), null);
  assert.equal(model([{ address: "t1", labels: { "claude.model": "{}" } }], "t1"), null);
});

// The workbench layout's right panel: a column whose stack `panel-body` holds the panels.
const tree = (hidden, active) => ({ id: "root", type: "row", children: [
  { id: "panel", type: "column", hidden, children: [{ id: "panel-body", type: "stack", active, children: [] }] },
] });

test("panelToggle shows the context panel when the panel is hidden or shows another", () => {
  const show = [["layout.select", { stack: "panel-body", child: "context" }], ["layout.show", { id: "panel" }]];
  assert.deepEqual(panelToggle(tree(true, "context")), show);
  assert.deepEqual(panelToggle(tree(false, "files")), show);
});

test("panelToggle hides the panel while it shows the context panel", () => {
  assert.deepEqual(panelToggle(tree(false, "context")), [["layout.hide", { id: "panel" }]]);
  assert.deepEqual(panelToggle(tree(undefined, "context")), [["layout.hide", { id: "panel" }]]);
});
