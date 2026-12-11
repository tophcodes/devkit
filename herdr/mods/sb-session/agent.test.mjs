import test from "node:test";
import assert from "node:assert/strict";
import { shownAgent } from "./agent.js";

const space = { id: "s1" };
const agents = [
  { address: "t0", space: "s0" },
  { address: "t2", space: "s1" },
  { address: "t1", space: "s1" },
];
const terminals = [{ address: "t1" }, { address: "t2", parent: "t1" }];

test("the focused agent terminal of the shown space is the session's agent", () => {
  assert.equal(shownAgent(space, agents, { terminal: "t2", agent: "t1" }, terminals).address, "t2");
  assert.equal(shownAgent(space, agents, { terminal: "t9", agent: "t2" }, terminals).address, "t2");
});

test("focus on another space's agent or on no agent falls back to the space's own agent", () => {
  assert.equal(shownAgent(space, agents, { terminal: "t0", agent: "t0" }, terminals).address, "t1");
  assert.equal(shownAgent(space, agents, { terminal: "hx", agent: null }, terminals).address, "t1");
  assert.equal(shownAgent(space, agents, null, terminals).address, "t1");
});

test("a space without agents, or no shown space, has none", () => {
  assert.equal(shownAgent({ id: "s9" }, agents, { terminal: "t0", agent: "t0" }, terminals), null);
  assert.equal(shownAgent(null, agents, { terminal: "t0" }, terminals), null);
});
