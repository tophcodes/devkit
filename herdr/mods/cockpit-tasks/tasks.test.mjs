import test from "node:test";
import assert from "node:assert/strict";
import { machineOf, agentChange, parseTasks } from "./tasks.js";

test("machine from address", () => {
  assert.equal(machineOf("fram/t13"), "fram");
  assert.equal(machineOf("t13"), null);
});

test("the change comes from herdr.change, else from herdr.tasks", () => {
  assert.deepEqual(agentChange({ "herdr.change": "a" }), { change: "a", claimed: [] });
  assert.deepEqual(agentChange({ "herdr.tasks": "b:2.1,2.2" }), { change: "b", claimed: ["2.1", "2.2"] });
  assert.deepEqual(agentChange({ "herdr.change": "a", "herdr.tasks": "a:1.1" }), { change: "a", claimed: ["1.1"] });
  assert.deepEqual(agentChange({ "herdr.change": "a", "herdr.tasks": "b:1.1" }), { change: "a", claimed: [] });
  assert.equal(agentChange({}), null);
  assert.equal(agentChange({ "herdr.tasks": "" }), null);
});

test("tasks.md checkboxes with their sections", () => {
  const md = "# Tasks\n\n## 1. Labels\n\n- [x] 1.1 Set it\n- [ ] 1.2 Clear it\n\n## Follow-up\n\n- [ ] no id here\n- not a task\n";
  assert.deepEqual(parseTasks(md), [
    { id: "1.1", text: "Set it", done: true, section: "1. Labels" },
    { id: "1.2", text: "Clear it", done: false, section: "1. Labels" },
    { id: null, text: "no id here", done: false, section: "Follow-up" },
  ]);
});
