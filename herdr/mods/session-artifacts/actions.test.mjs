import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIND_SCRIPT, menuHeight, menuItems, parseKind } from "./actions.js";

const labels = (items) => items.map((it) => (it.separator ? "---" : it.label));
const disabledOf = (items) => Object.fromEntries(items.filter((it) => it.disabled).map((it) => [it.id, it.tooltip]));

test("menuItems lays out a file's menu", () => {
  const items = menuItems("/home/ada/report.md", { pinned: false, machine: null, kind: "text" });
  assert.deepEqual(labels(items), ["Open", "Open in helix", "Open in helix pane", "Open in default app", "Show in folder",
    "---", "Copy path", "Copy file", "---", "Pin"]);
  assert.ok(items.every((it) => !it.disabled));
});

test("menuItems disables Show in folder for a file on another machine", () => {
  const items = menuItems("/home/ada/report.md", { pinned: true, machine: "fram", kind: "text" });
  assert.equal(labels(items).at(-1), "Unpin");
  assert.deepEqual(disabledOf(items), { show: "On fram" });
});

test("menuItems greys out the helix entries unless the file is text", () => {
  const helix = (kind) => disabledOf(menuItems("/a.png", { pinned: false, machine: null, kind }));
  assert.deepEqual(helix("binary"), { "open-helix": "Binary file", "open-helix-pane": "Binary file" });
  assert.deepEqual(helix("missing"), { "open-helix": "File not found", "open-helix-pane": "File not found" });
  assert.deepEqual(helix(undefined), { "open-helix": "Checking the file…", "open-helix-pane": "Checking the file…" });
  assert.deepEqual(helix(null), { "open-helix": "Cannot read the file", "open-helix-pane": "Cannot read the file" });
});

test("menuItems lays out a URL's menu", () => {
  const items = menuItems("https://example.com/a", { pinned: false, machine: "fram" });
  assert.deepEqual(labels(items), ["Open in browser", "Copy link", "---", "Pin"]);
  assert.deepEqual(items.filter((it) => !it.separator).map((it) => it.id), ["open", "copy-path", "pin"]);
});

test("menuHeight counts rows and separators", () => {
  assert.equal(menuHeight(menuItems("https://example.com/a", { pinned: false, machine: null })), 12 + 3 * 32 + 11);
});

test("KIND_SCRIPT tells text, binary and missing files apart", () => {
  const dir = mkdtempSync(join(tmpdir(), "artifacts-kind-"));
  writeFileSync(join(dir, "a.md"), "# hello\n");
  writeFileSync(join(dir, "empty"), "");
  writeFileSync(join(dir, "a.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
  const kind = (name) => parseKind(execFileSync("sh", ["-c", KIND_SCRIPT, "kind", join(dir, name)], { encoding: "utf8" }));
  assert.equal(kind("a.md"), "text");
  assert.equal(kind("empty"), "text");
  assert.equal(kind("a.png"), "binary");
  assert.equal(kind("gone"), "missing");
  assert.equal(parseKind("oops"), null);
});
