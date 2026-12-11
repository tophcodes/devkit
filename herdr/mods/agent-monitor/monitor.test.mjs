import test from "node:test";
import assert from "node:assert/strict";
import { checkboxes, ordered, parseTasks, parseTouched, progress, tasksPath } from "./monitor.js";

const TASKS = `# Tasks

## 2. File viewer

- [x] 2.1 Probe whether images show
- [ ] 2.2 Move the copy cache
- [ ] 2.3 Show images
- [X] 2.10 Ten
  - [x] 3 a nested single id
- [x] not a task line
`;

test("herdr.tasks splits at the first colon, then at commas", () => {
  assert.deepEqual(parseTasks("retire-nomad:2.1,2.2,2.3"), { change: "retire-nomad", ids: ["2.1", "2.2", "2.3"] });
  assert.deepEqual(parseTasks("c:1.1, 1.2,,1.1"), { change: "c", ids: ["1.1", "1.2"] });
  assert.deepEqual(parseTasks("c:a:b"), { change: "c", ids: ["a:b"] });
  for (const v of [undefined, null, "", "retire-nomad", ":2.1", "c:", "c: , "]) assert.equal(parseTasks(v), null, String(v));
});

test("herdr.touched is change names joined by colons", () => {
  assert.deepEqual(parseTouched("a:b::c"), ["a", "b", "c"]);
  assert.deepEqual(parseTouched(""), []);
  assert.deepEqual(parseTouched(undefined), []);
});

test("checkbox lines map task ids to their mark", () => {
  assert.deepEqual([...checkboxes(TASKS)], [["2.1", true], ["2.2", false], ["2.3", false], ["2.10", true], ["3", true]]);
});

test("progress counts the declared ids that are checked", () => {
  assert.deepEqual(progress(TASKS, ["2.1", "2.2", "2.3"]), { done: 1, total: 3 });
  assert.deepEqual(progress(TASKS, ["2.1", "2.10"]), { done: 2, total: 2 });
  assert.deepEqual(progress(TASKS, ["2.1", "9.9"]), { done: 1, total: 2 }, "an unknown id counts as open");
  assert.deepEqual(progress("", ["2.1"]), { done: 0, total: 1 });
});

test("the tasks path lies under the agent's folder", () => {
  assert.equal(tasksPath("/home/t/devkit/", "x"), "/home/t/devkit/openspec/changes/x/tasks.md");
});

test("waiting agents come first, model order within a status", () => {
  const list = [
    { address: "a", status: "idle" }, { address: "b", status: "working" }, { address: "c", status: "blocked" },
    { address: "d", status: "done" }, { address: "e", status: "blocked" },
  ];
  assert.deepEqual(ordered(list).map((a) => a.address), ["c", "e", "d", "b", "a"]);
});
