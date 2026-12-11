// Checks layouts/workbench.json against the layout rules in herdr-app's AGENTS.md (node types,
// block contents, stacks, sizes, colours) and against the slots the workbench mods expect.
// herdr-app validates a layout only in a running window, so this test runs those checks in CI.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const layout = JSON.parse(readFileSync(new URL("./workbench.json", import.meta.url), "utf8"));
const keys = JSON.parse(readFileSync(new URL("../keys.json", import.meta.url), "utf8"));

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

test("every node has a unique id and a known type", () => {
  assert.equal(byId.size, nodes.length);
  for (const { node } of nodes) {
    assert.ok(typeof node.id === "string" && node.id, "id");
    assert.ok(["block", "row", "column", "stack"].includes(node.type), `${node.id}: type ${node.type}`);
  }
});

test("blocks hold one content, containers hold children", () => {
  for (const { node } of nodes) {
    if (node.type === "block") {
      const forms = ["mod", "terminal", "tab", "agent"].filter((k) => k in (node.content ?? {}));
      assert.equal(forms.length, 1, `${node.id}: content`);
      assert.equal(node.children, undefined, `${node.id}: a block has no children`);
    } else {
      assert.ok(node.children?.length, `${node.id}: children`);
      assert.equal(node.content, undefined, `${node.id}: a container has no content`);
    }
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

test("the theme has a light and a dark variant", () => {
  assert.ok(layout.theme.light && layout.theme.dark);
});

const modOf = (id) => byId.get(id)?.content?.mod;

test("the sidebar holds the host tree and the agent monitor at its bottom", () => {
  const sidebar = byId.get("sidebar");
  assert.equal(modOf("hosts"), "wb-sidebar");
  assert.equal(sidebar.children.at(-1).id, "agent-monitor");
  assert.equal(modOf("agent-monitor"), "agent-monitor");
});

test("beside the sidebar: the switch bar above the stack center", () => {
  const work = byId.get("work");
  assert.deepEqual(work.children.map((c) => c.id), ["topbar", "center"]);
  assert.equal(modOf("topbar"), "wb-topbar");
  const center = byId.get("center");
  assert.equal(center.type, "stack");
  assert.deepEqual(center.children.map((c) => c.id), ["cockpit", "board"]);
  assert.equal(modOf("board"), "change-board");
});

test("the cockpit: the tab beside a column of tasks, switch and Files | History stack", () => {
  const cockpit = byId.get("cockpit");
  assert.equal(cockpit.type, "row");
  assert.equal(byId.get("main").content.tab, "active");
  assert.equal(modOf("cockpit-tasks"), "cockpit-tasks");
  assert.equal(modOf("cockpit-switch"), "cockpit-switch");
  const panel = byId.get("cockpit-panel");
  assert.equal(panel.type, "stack");
  assert.deepEqual(panel.children.map((c) => modOf(c.id)), ["cockpit-files", "jj-history"]);
});

test("the bottom bar is a row of segments at most 28 px high", () => {
  const bar = byId.get("bottom-bar");
  assert.equal(bar.type, "row");
  assert.ok(bar.size.px <= 28);
  assert.deepEqual(bar.children.map((c) => modOf(c.id)), ["sb-limits", "sb-context", "sb-machines", "quick-actions"]);
});

test("the layout's keys reach mods it shows", () => {
  const shown = new Set(nodes.map(({ node }) => node.content?.mod).filter(Boolean));
  for (const action of Object.values(keys["layout:workbench"])) {
    if (typeof action !== "string") continue;
    const [name] = action.split(":");
    const mod = name.includes(".") ? name.slice(0, name.indexOf(".")) : null;
    // App commands are namespaced the same way; only names that are no app command are mods.
    if (mod && !["layout", "pane", "tab", "space", "agent", "terminal", "app", "window", "mod", "overlay"].includes(mod)) {
      assert.ok(shown.has(mod), `${action}: mod ${mod} is not in the layout`);
    }
  }
});
