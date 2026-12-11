import test from "node:test";
import assert from "node:assert/strict";
import { agentsOn, artifacts, changeDir, parseMeta, parseTasks, specDeltas, stage } from "./issue.js";

test("an open change lies under changes/, an archived one under changes/archive/", () => {
  assert.equal(changeDir("/r", "board", false), "/r/openspec/changes/board");
  assert.equal(changeDir("/r", "2026-12-11-board", true), "/r/openspec/changes/archive/2026-12-11-board");
});

test("tasks group under their ## headings and count done items", () => {
  const md = [
    "# Tasks",
    "",
    "- [x] loose item",
    "## 1. Labels",
    "",
    "- [x] 1.1 Set the label",
    "- [ ] 1.2 Clear it",
    "  more text under 1.2",
    "## 2. Board",
    "- [X] 2.1 Draw it",
    "  - [ ] 2.1.1 nested",
    "* [ ] 2.2 star bullet",
    "- [] not an item",
  ].join("\n");
  const { groups, done, total } = parseTasks(md);
  assert.deepEqual(groups.map((g) => g.title), [null, "1. Labels", "2. Board"]);
  assert.deepEqual(groups[1].items, [{ done: true, text: "1.1 Set the label" }, { done: false, text: "1.2 Clear it" }]);
  assert.deepEqual(groups[2].items.map((i) => i.done), [true, false, false]);
  assert.deepEqual([done, total], [3, 6]);
});

test("a tasks file without loose items has no untitled group, and none at all is empty", () => {
  assert.deepEqual(parseTasks("## A\n- [ ] one\n").groups.map((g) => g.title), ["A"]);
  assert.deepEqual(parseTasks(null), { groups: [], done: 0, total: 0 });
});

test(".openspec.yaml gives schema and created", () => {
  assert.deepEqual(parseMeta("schema: spec-driven\ncreated: 2026-12-11\n"), { schema: "spec-driven", created: "2026-12-11" });
  assert.deepEqual(parseMeta("schema: 'idea'\nskip_specs: true\n"), { schema: "idea", created: null });
  assert.deepEqual(parseMeta(null), { schema: null, created: null });
});

test("spec deltas come from specs/<cap>/spec.md, sorted", () => {
  const files = ["./proposal.md", "./specs/workbench/spec.md", "./specs/agent-labels/spec.md", "./specs/notes.md"];
  assert.deepEqual(specDeltas(files), [
    { cap: "agent-labels", path: "specs/agent-labels/spec.md" },
    { cap: "workbench", path: "specs/workbench/spec.md" },
  ]);
});

test("without a status the files decide which artifacts are present", () => {
  const files = ["./tasks.md", "./design.md", "./proposal.md", "./specs/b/spec.md", "./specs/a/spec.md"];
  assert.deepEqual(artifacts(files, null), ["proposal", "design", "specs/a", "specs/b", "tasks"]);
  assert.deepEqual(artifacts(["./idea.md"], null), ["idea"]);
});

test("with a status only done artifacts count", () => {
  const status = {
    artifacts: [
      { id: "proposal", status: "done" },
      { id: "specs", status: "done" },
      { id: "design", status: "ready" },
      { id: "tasks", status: "blocked" },
    ],
    artifactPaths: { specs: { existingOutputPaths: ["/r/openspec/changes/c/specs/z/spec.md", "/r/openspec/changes/c/specs/y/spec.md"] } },
  };
  assert.deepEqual(artifacts(["./proposal.md", "./design.md"], status), ["proposal", "specs/y", "specs/z"]);
});

test("the stage follows the board's rule", () => {
  const base = { archived: false, schema: "spec-driven", done: 0, total: 4, agents: 0 };
  assert.equal(stage({ ...base, archived: true, done: 4 }), "archived");
  assert.equal(stage({ ...base, schema: "idea", agents: 1 }), "idea");
  assert.equal(stage(base), "proposed");
  assert.equal(stage({ ...base, agents: 1 }), "progress");
  assert.equal(stage({ ...base, done: 2 }), "progress");
  assert.equal(stage({ ...base, done: 4 }), "ready");
  assert.equal(stage({ ...base, total: 0, agents: 1 }), "progress");
});

test("agents on a change are those labelled with its name", () => {
  const agents = [{ address: "t1" }, { address: "fram/t2" }, { address: "t3" }];
  const terminals = [
    { address: "t1", labels: { "herdr.change": "board" } },
    { address: "fram/t2", labels: { "herdr.change": "other" } },
    { address: "t3" },
  ];
  assert.deepEqual(agentsOn("board", agents, terminals), [{ address: "t1" }]);
});
