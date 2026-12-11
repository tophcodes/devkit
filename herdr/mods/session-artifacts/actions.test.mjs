import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileCommand, dirOf, fileUri, menuItems, openCommand, revealCommands } from "./actions.js";

test("fileUri percent-encodes each segment and keeps the slashes", () => {
  assert.equal(fileUri("/home/ada/report.md"), "file:///home/ada/report.md");
  assert.equal(fileUri("/home/ada/My Files/a#1%.png"), "file:///home/ada/My%20Files/a%231%25.png");
  assert.equal(fileUri("/tmp/Ä ü.txt"), "file:///tmp/%C3%84%20%C3%BC.txt");
});

test("dirOf gives the containing folder", () => {
  assert.equal(dirOf("/home/ada/report.md"), "/home/ada");
  assert.equal(dirOf("/report.md"), "/");
});

test("openCommand uses the platform's opener", () => {
  assert.deepEqual(openCommand(true, "/a/b.pdf"), ["open", "/a/b.pdf"]);
  assert.deepEqual(openCommand(false, "/a/b.pdf"), ["xdg-open", "/a/b.pdf"]);
});

test("revealCommands selects the file: open -R on macOS, FileManager1 then the folder on Linux", () => {
  assert.deepEqual(revealCommands(true, "/a/b c.md"), [["open", "-R", "/a/b c.md"]]);
  const [dbus, fallback] = revealCommands(false, "/a/b c.md");
  assert.equal(dbus[0], "dbus-send");
  assert.ok(dbus.includes("org.freedesktop.FileManager1.ShowItems"));
  assert.ok(dbus.includes("array:string:file:///a/b%20c.md"));
  assert.deepEqual(fallback, ["xdg-open", "/a"]);
});

test("copyFileCommand offers a uri-list on Linux and a file URL on macOS", () => {
  const linux = copyFileCommand(false, "/a/b c.md");
  assert.equal(linux[0], "sh");
  assert.match(linux[2], /wl-copy --type text\/uri-list "\$1"/);
  assert.equal(linux.at(-1), "file:///a/b%20c.md\r\n");
  const mac = copyFileCommand(true, "/a/b c.md");
  assert.equal(mac[0], "osascript");
  assert.equal(mac.at(-1), "/a/b c.md");
  assert.ok(mac.some((a) => a.includes("writeObjects")));
});

const labels = (items) => items.map((it) => (it.separator ? "---" : it.label));

test("menuItems lays out a file's menu", () => {
  const items = menuItems("/home/ada/report.md", { pinned: false, machine: null });
  assert.deepEqual(labels(items), ["Open", "Open in default app", "Show in folder", "---", "Copy path", "Copy file", "---", "Pin"]);
  assert.ok(items.every((it) => !it.disabled));
});

test("menuItems disables the entries that need a local file for a file on another machine", () => {
  const items = menuItems("/home/ada/report.md", { pinned: true, machine: "fram" });
  assert.equal(labels(items).at(-1), "Unpin");
  const disabled = items.filter((it) => it.disabled);
  assert.deepEqual(disabled.map((it) => it.id), ["open-default", "show", "copy-file"]);
  assert.ok(disabled.every((it) => it.tooltip === "On fram"));
});

test("menuItems lays out a URL's menu", () => {
  const items = menuItems("https://example.com/a", { pinned: false, machine: "fram" });
  assert.deepEqual(labels(items), ["Open in browser", "Copy link", "---", "Pin"]);
  assert.deepEqual(items.filter((it) => !it.separator).map((it) => it.id), ["open", "copy-path", "pin"]);
});
