import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSegment, agentName, agentTabOf, fileIcon, parseBuffers, pillsOf, relativeTo } from "./bar.js";

test("a buffers file reads as the current path and the buffers in order", () => {
  const text = JSON.stringify({ current: "/r/b.md", buffers: ["/r/a.rs", "/r/b.md"] });
  assert.deepEqual(parseBuffers(text), { current: "/r/b.md", buffers: ["/r/a.rs", "/r/b.md"] });
  assert.deepEqual(parseBuffers('{"current":null,"buffers":[]}'), { current: null, buffers: [] });
});

test("a missing, half or foreign file reads as null; stray entries drop out", () => {
  assert.equal(parseBuffers(""), null);
  assert.equal(parseBuffers('{"current":"/a",'), null);
  assert.equal(parseBuffers('{"current":"/a"}'), null);
  assert.equal(parseBuffers("null"), null);
  assert.deepEqual(parseBuffers('{"current":7,"buffers":["/a",3,""]}'), { current: null, buffers: ["/a"] });
});

test("a pill shows the file name, the path relative to the repository as tip, and the current one", () => {
  const parsed = { current: "/r/src/b c.md", buffers: ["/r/a.rs", "/r/src/b c.md", "/elsewhere/x"] };
  assert.deepEqual(pillsOf(parsed, "/r/"), [
    { path: "/r/a.rs", name: "a.rs", tip: "a.rs", current: false },
    { path: "/r/src/b c.md", name: "b c.md", tip: "src/b c.md", current: true },
    { path: "/elsewhere/x", name: "x", tip: "/elsewhere/x", current: false },
  ]);
  assert.deepEqual(pillsOf(null, "/r"), []);
  assert.equal(relativeTo("/r", "/rx/a"), "/rx/a");
  assert.equal(relativeTo(null, "/r/a"), "/r/a");
});

test("AGENT stands for the agent's tab, else the first tab that is not helix", () => {
  const space = { id: "s1", tabs: [{ id: "h" }, { id: "a" }, { id: "b" }] };
  assert.equal(agentTabOf(space, [{ space: "s2", tab: "x" }, { space: "s1", tab: "b" }], "h"), "b");
  assert.equal(agentTabOf(space, [], "h"), "a");
  assert.equal(agentTabOf({ id: "s1", tabs: [{ id: "h" }] }, [], "h"), null);
  assert.equal(agentTabOf(null, [], null), null);
});

test("the shown segment follows the shown tab, and none shows over the board", () => {
  assert.equal(activeSegment({ shownTab: "a", helixTabId: "h", pills: 2 }), "agent");
  assert.equal(activeSegment({ shownTab: "a", helixTabId: null, pills: 0 }), "agent");
  assert.equal(activeSegment({ shownTab: "h", helixTabId: "h", pills: 2 }), "files");
  assert.equal(activeSegment({ shownTab: "h", helixTabId: "h", pills: 0 }), null);
  assert.equal(activeSegment({ shownTab: "a", helixTabId: "h", pills: 2, boardShown: true }), null);
});

test("a file tab's icon follows the file type, else the generic file icon", () => {
  assert.equal(fileIcon("flake.nix"), "icons/nix.svg");
  assert.equal(fileIcon("main.RS"), "icons/cargo.svg");
  assert.equal(fileIcon("Dockerfile"), "icons/docker.svg");
  assert.equal(fileIcon("README.md"), "mods/files/file.svg");
  assert.equal(fileIcon("justfile"), "mods/files/file.svg");
});

test("the agent tab shows the model's display name, else the program's name", () => {
  const labels = { "claude.model": JSON.stringify({ display_name: "Opus 5.5", id: "claude-opus-5-5" }) };
  assert.equal(agentName(labels, { name: "Claude Code" }), "Opus 5.5");
  assert.equal(agentName({ "claude.model": "{" }, { name: "Claude Code" }), "Claude Code");
  assert.equal(agentName({}, null), "Agent");
});
