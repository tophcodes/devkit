import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LABEL, breakdownKey, focusedAgent, contextPercent, breakdown, model } from "./context.js";

// The `get_context_usage` answer the agent-chat fixture recorded.
const answer = readFileSync(new URL("../agent-chat/fixtures/context.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .find((e) => e.type === "control_response").response.response;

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

test("breakdownKey carries the agent-chat prefix and the address", () => {
  assert.equal(breakdownKey("fram/t2"), "agent-chat.context.fram/t2");
});

test("breakdown from the recorded answer", () => {
  const b = breakdown(answer);
  assert.equal(b.total, 3029);
  assert.equal(b.max, 1000000);
  assert.equal(b.percent, 0);
  assert.deepEqual(b.rows, [
    { id: "system_prompt", name: "System prompt", tokens: 2621, kind: "used" },
    { id: "messages", name: "Messages", tokens: 408, kind: "used" },
    { id: "autocompact_buffer", name: "Autocompact buffer", tokens: 33000, kind: "buffer" },
    { id: "free_space", name: "Free space", tokens: 963971, kind: "free" },
  ]);
});

test("no answer, no breakdown", () => {
  assert.equal(breakdown(undefined), null);
  assert.equal(breakdown({ totalTokens: 1 }), null);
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
