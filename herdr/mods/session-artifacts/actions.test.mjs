import { test } from "node:test";
import assert from "node:assert/strict";
import { menuItems } from "./actions.js";

const labels = (items) => items.map((it) => (it.separator ? "---" : it.label));

test("menuItems lays out a file's menu", () => {
  const items = menuItems("/home/ada/report.md", { pinned: false, machine: null });
  assert.deepEqual(labels(items), ["Open", "Open in default app", "Show in folder", "---", "Copy path", "Copy file", "---", "Pin"]);
  assert.ok(items.every((it) => !it.disabled));
});

test("menuItems disables Show in folder for a file on another machine", () => {
  const items = menuItems("/home/ada/report.md", { pinned: true, machine: "fram" });
  assert.equal(labels(items).at(-1), "Unpin");
  const disabled = items.filter((it) => it.disabled);
  assert.deepEqual(disabled.map((it) => it.id), ["show"]);
  assert.ok(disabled.every((it) => it.tooltip === "On fram"));
});

test("menuItems lays out a URL's menu", () => {
  const items = menuItems("https://example.com/a", { pinned: false, machine: "fram" });
  assert.deepEqual(labels(items), ["Open in browser", "Copy link", "---", "Pin"]);
  assert.deepEqual(items.filter((it) => !it.separator).map((it) => it.id), ["open", "copy-path", "pin"]);
});
