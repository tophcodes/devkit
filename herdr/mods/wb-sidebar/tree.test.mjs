import test from "node:test";
import assert from "node:assert/strict";
import { hostGroups, agentOrder, tabPanes, mergeRecent, filterRecent, resolvePath } from "./tree.js";

test("spaces group under their host, this computer first", () => {
  const spaces = [
    { id: "a", machine: null },
    { id: "fram/b", machine: "fram" },
    { id: "c", machine: null },
  ];
  const groups = hostGroups(spaces, [{ name: null, layout: "ready" }, { name: "fram", layout: "ready" }, { name: "vasa", layout: "unavailable" }]);
  assert.deepEqual(groups.map((g) => [g.machine, g.spaces.map((s) => s.id), g.layout]), [
    [null, ["a", "c"], "ready"],
    ["fram", ["fram/b"], "ready"],
    ["vasa", [], "unavailable"],
  ]);
});

test("a tab's panes keep their order", () => {
  const panes = [{ pane: "p1", tab: "t1" }, { pane: "p2", tab: "t2" }, { pane: "p3", tab: "t1" }];
  assert.deepEqual(tabPanes(panes, "t1").map((p) => p.pane), ["p1", "p3"]);
});

test("recent spaces: newest first, no duplicates, no empty folders, bounded", () => {
  const old = [{ machine: null, folder: "/a" }, { machine: "fram", folder: "/a" }];
  const next = mergeRecent(old, [{ machine: "fram", folder: "/a" }, { machine: null, folder: "" }, { folder: "/b" }], 3);
  assert.deepEqual(next, [{ machine: "fram", folder: "/a" }, { machine: null, folder: "/b" }, { machine: null, folder: "/a" }]);
  assert.equal(mergeRecent(old, [{ machine: null, folder: "/a" }]), old);
});

test("the picker filters recent entries by every word", () => {
  const recent = [{ machine: null, folder: "/home/toph/infra" }, { machine: "fram", folder: "/home/toph/code/devkit" }];
  assert.deepEqual(filterRecent(recent, "fram dev"), [recent[1]]);
  assert.deepEqual(filterRecent(recent, ""), recent);
});

test("an empty path is the home folder", () => {
  assert.equal(resolvePath("", "/home/toph"), "/home/toph");
  assert.equal(resolvePath("  ~ ", "/home/toph"), "/home/toph");
  assert.equal(resolvePath("~/code", "/home/toph/"), "/home/toph/code");
  assert.equal(resolvePath("/srv", "/home/toph"), "/srv");
});

test("agents follow the sidebar: host, then space, then tab", () => {
  const groups = hostGroups(
    [{ id: "fram/b", machine: "fram" }, { id: "a", machine: null }],
    [{ name: null, layout: "ready" }, { name: "fram", layout: "ready" }],
  );
  const agents = [
    { address: "fram/t1", space: "fram/b" },
    { address: "t2", space: "a" },
    { address: "t3", space: "a" },
    { address: "x/t4", space: "gone" },
  ];
  assert.deepEqual(agentOrder(groups, agents), ["t2", "t3", "fram/t1", "x/t4"]);
});
