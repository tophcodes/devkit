// Checks layouts/workbench.json against the layout rules in herdr-app's AGENTS.md (ids, node
// types, stacks, sizes, colours) and checks that every mod it names exists.
// herdr-app validates a layout only in a running window, so this test runs those checks in CI.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const layout = JSON.parse(readFileSync(new URL("./workbench.json", import.meta.url), "utf8"));

const nodes = [];
(function walk(node, parent) {
  nodes.push({ node, parent });
  for (const c of node.children ?? []) walk(c, node);
})(layout, null);
const byId = new Map(nodes.map(({ node }) => [node.id, node]));
const ROOT_ONLY = ["titlebar", "traffic_lights", "window_blur", "title", "preview", "terminal_menu", "link_handlers", "toast", "options"];
const THEME_COLOURS = new Set(["background", "canvas", "chrome", "surface", "popover", "raised", "hover", "selected", "border", "input",
  "foreground", "muted", "dim", "accent", "accent_foreground", "solid", "solid_foreground", "selection",
  "working", "blocked", "done", "idle", "unknown", ...Array.from({ length: 16 }, (_, i) => `ansi${i}`)]);
// The mods herdr-app 0.1.21 ships (the mod entries of its installed.json). CI has no herdr-app
// home to read them from.
const SHIPPED = new Set(["agents", "changes", "confirm", "files", "help", "machine-add", "menu", "new-menu", "pane", "peek",
  "picker", "prompt", "sheet-pane", "sheet-side", "sheet-tabs", "spaces", "tabs", "terminals-bar", "terminals-pane", "toast",
  "win98", "workspace-chrome", "workspace-status", "worktree"]);

test("every node has a unique id and a known type", () => {
  assert.equal(byId.size, nodes.length);
  for (const { node } of nodes) {
    assert.ok(typeof node.id === "string" && node.id, "id");
    assert.ok(["block", "row", "column", "stack"].includes(node.type), `${node.id}: type ${node.type}`);
  }
});

test("a stack's active child is one of its children", () => {
  for (const { node } of nodes.filter(({ node }) => node.type === "stack")) {
    assert.ok(node.children.some((c) => c.id === node.active), `${node.id}: active ${node.active}`);
  }
});

test("sizes are px or weight, root-only fields sit on the root", () => {
  for (const { node, parent } of nodes) {
    if (node.size) assert.ok(Object.keys(node.size).length === 1 && ("px" in node.size || "weight" in node.size), `${node.id}: size`);
    if (parent) for (const k of ROOT_ONLY) assert.ok(!(k in node), `${node.id}: ${k} is root only`);
  }
});

test("colours are theme names, never hex", () => {
  (function walk(value, path) {
    if (typeof value === "string") assert.ok(!/^#[0-9a-f]{3,8}$/i.test(value), `${path}: ${value}`);
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
  })(layout, "root");
  for (const { node } of nodes) {
    for (const c of [node.background, node.border?.color, node.divider?.color, node.focus?.border?.color]) {
      if (c !== undefined) assert.ok(THEME_COLOURS.has(c), `${node.id}: colour ${c}`);
    }
  }
});

test("every mod the layout names is in herdr/mods or shipped with herdr-app", () => {
  const named = new Set([...(layout.link_handlers ?? []), layout.terminal_menu, layout.toast].filter(Boolean));
  (function walk(value) {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      if (typeof value.mod === "string") named.add(value.mod);
      Object.values(value).forEach(walk);
    }
  })(layout);
  assert.ok(named.size > 0);
  for (const mod of named) {
    const own = existsSync(new URL(`../mods/${mod}/mod.json`, import.meta.url));
    assert.ok(own || SHIPPED.has(mod), `${mod}: neither in herdr/mods nor shipped`);
  }
});

test("the sidebar lists sessions over projects, and the view stack switches tabs and board", () => {
  const lists = byId.get("sidebar-lists");
  assert.deepEqual(lists.children.map((c) => c.content?.props?.part), ["spaces", "projects"]);
  assert.ok(lists.children.every((c) => c.content.mod === "wb-side"));
  // wb-side and the rail (wb-tabs) select these children of the stack `view` by id.
  assert.deepEqual(byId.get("view").children.map((c) => c.id), ["tabs-view", "board-view"]);
});

test("the work column runs from the session bar to the status bar, the rail sits at the right edge", () => {
  assert.equal(byId.get("tabs"), undefined);
  assert.deepEqual(byId.get("work").children.map((c) => c.id), ["session-bar", "work-body", "status-bar"]);
  const bar = byId.get("session-bar");
  assert.equal(bar.window_drag, true);
  assert.deepEqual(bar.content, { mod: "wb-tabs", props: { part: "tabs" } });
  const rail = layout.children.at(-1);
  assert.equal(rail.id, "rail");
  assert.equal(rail.window_drag, true);
  assert.deepEqual(rail.content, { mod: "wb-tabs", props: { part: "rail" } });
  // The rail's panel buttons select these children of `panel-body` by id.
  assert.deepEqual(byId.get("panel-body").children.map((c) => c.id), ["files", "changes", "openspec", "artifacts", "context"]);
});

test("the status bar is a slim chrome row: the session on the left, context, limits and model at the right end", () => {
  const bar = byId.get("status-bar");
  assert.equal(bar.type, "row");
  assert.ok(bar.size.px <= 36, "at most 36 px high");
  assert.equal(bar.background, undefined, "shows the window chrome");
  assert.equal(bar.border, undefined);
  const [session, ...segments] = bar.children;
  assert.deepEqual(session.content, { mod: "sb-session" });
  assert.deepEqual(session.size, { weight: 1 });
  assert.deepEqual(segments.map((c) => c.content),
    [{ mod: "sb-context" }, { mod: "sb-limits" }, { mod: "sb-context", props: { part: "model" } }]);
  // The segments draw their chips at the right end of a fixed-width block.
  assert.ok(segments.every((c) => c.type === "block" && "px" in c.size));
});
