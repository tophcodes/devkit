import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { READ, absolute, ago, display, emptyList, entriesOf, extract, merge, newestFirst, parseRead, sessionOf, togglePin } from "./artifacts.js";

const SESSION = "0b6f1c2e-5d7a-4c1e-9a3b-2f8e4d6c1a90";

// Records in the shape Claude Code 2.1 writes to ~/.claude/projects/<project>/<session>.jsonl.
const assistant = (timestamp, content, extra = {}) => JSON.stringify({
  parentUuid: "4a1f0c8e-0000-4000-8000-000000000001", isSidechain: false, userType: "external",
  cwd: "/home/ada/code/demo", sessionId: SESSION, version: "2.1.323", gitBranch: "main",
  message: { model: "claude-opus-5-5", id: "msg_01Demo", type: "message", role: "assistant", content,
    stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 3, output_tokens: 40 } },
  requestId: "req_01Demo", type: "assistant", uuid: "4a1f0c8e-0000-4000-8000-000000000002", timestamp, ...extra,
});
const user = (timestamp, content) => JSON.stringify({
  parentUuid: null, isSidechain: false, userType: "external", cwd: "/home/ada/code/demo", sessionId: SESSION,
  type: "user", message: { role: "user", content }, uuid: "4a1f0c8e-0000-4000-8000-000000000003", timestamp,
});

test("extract finds URLs and file paths and strips wrapping and trailing punctuation", () => {
  const text = [
    "The report is at `/home/ada/code/demo/report.md`, the shot at ~/shots/one.png.",
    "See [the docs](https://example.com/docs/page_(v2)) and **https://example.org/a?b=1**.",
    "Run `cat /etc/hosts` or open </srv/data/out.json>; the folder /home/ada/code/demo stays out.",
    "A dotfile: ~/.config/app.toml, a dot folder ~/.aws, a line: /src/main.rs:12:4, a glob /src/*.rs, a URL path http://localhost:5173/app/index.html",
    "A path with spaces: `/home/ada/My Files/notes.txt`",
  ].join("\n");
  assert.deepEqual(extract(text), [
    "/home/ada/code/demo/report.md",
    "~/shots/one.png",
    "https://example.com/docs/page_(v2)",
    "https://example.org/a?b=1",
    "/srv/data/out.json",
    "~/.config/app.toml",
    "/src/main.rs",
    "http://localhost:5173/app/index.html",
    "/home/ada/My Files/notes.txt",
  ]);
});

test("extract skips paths inside words and URLs, and folders", () => {
  assert.deepEqual(extract("and/or a/b.md https://x.dev/y/z.md /usr/bin /opt/thing/"), ["https://x.dev/y/z.md"]);
  assert.deepEqual(extract("/etc/hosts"), []);
  assert.deepEqual(extract("curl http://$HOST:8080/x.json"), []);
});

test("entriesOf reads assistant text blocks only", () => {
  const at = "2026-12-11T10:00:00.000Z";
  assert.deepEqual(entriesOf(assistant(at, [{ type: "text", text: "Wrote ~/out/a.md and https://example.com" }]), "/home/ada"), [
    { target: "/home/ada/out/a.md", kind: "file", at: Date.parse(at) },
    { target: "https://example.com", kind: "url", at: Date.parse(at) },
  ]);
  assert.deepEqual(entriesOf(assistant(at, [{ type: "thinking", thinking: "maybe /tmp/x.md", signature: "s" }])), []);
  assert.deepEqual(entriesOf(assistant(at, [{ type: "tool_use", id: "toolu_1", name: "Read", input: { file_path: "/a/b.md" } }])), []);
  assert.deepEqual(entriesOf(user(at, [{ type: "tool_result", tool_use_id: "toolu_1", content: "/a/b.md" }])), []);
  assert.deepEqual(entriesOf(user(at, "please look at /a/b.md")), []);
  assert.deepEqual(entriesOf(assistant(at, [{ type: "text", text: "/a/b.md" }], { isSidechain: true })), []);
  assert.deepEqual(entriesOf("{not json"), []);
  // Without a home, a `~` path stays as written.
  assert.equal(entriesOf(assistant(at, [{ type: "text", text: "~/a.md" }]))[0].target, "~/a.md");
});

test("merge keeps one entry per target at its latest mention, newest first", () => {
  const list = emptyList();
  merge(list, [{ target: "/a.md", kind: "file", at: 1 }, { target: "/b.md", kind: "file", at: 1 }]);
  merge(list, [{ target: "/c.md", kind: "file", at: 2 }]);
  assert.deepEqual(newestFirst(list).map((e) => e.target), ["/c.md", "/b.md", "/a.md"]);
  merge(list, [{ target: "/a.md", kind: "file", at: 3 }]);
  assert.deepEqual(newestFirst(list).map((e) => e.target), ["/a.md", "/c.md", "/b.md"]);
  assert.equal(list.byTarget.size, 3);
});

test("pins toggle per session and drop empty sessions", () => {
  let pins = togglePin(undefined, "vps:s1", "/a.md");
  pins = togglePin(pins, "vps:s1", "/b.md");
  assert.deepEqual(pins, { "vps:s1": ["/a.md", "/b.md"] });
  pins = togglePin(togglePin(pins, "vps:s1", "/a.md"), "vps:s1", "/b.md");
  assert.deepEqual(pins, {});
});

test("display shortens home, splits name and drops the scheme", () => {
  assert.deepEqual(display("/home/ada/out/a.md", "/home/ada"), { dir: "~/out/", name: "a.md", tail: "" });
  assert.deepEqual(display("/srv/a.md", "/home/ada"), { dir: "/srv/", name: "a.md", tail: "" });
  assert.deepEqual(display("https://example.com:8443/x?y", null), { dir: "", name: "example.com:8443", tail: "/x?y" });
  assert.equal(absolute("~/a.md", "/home/ada"), "/home/ada/a.md");
  assert.equal(sessionOf(`/home/ada/.claude/projects/-home-ada-code-demo/${SESSION}.jsonl`), SESSION);
});

test("ago is short", () => {
  assert.deepEqual([0, 59e3, 3 * 60e3, 2 * 3600e3, 5 * 86400e3].map((d) => ago(1e12 - d, 1e12)), ["now", "now", "3m", "2h", "5d"]);
});

test("READ returns the complete new lines and where to read next", () => {
  const dir = mkdtempSync(join(tmpdir(), "session-artifacts-"));
  const file = join(dir, `${SESSION}.jsonl`);
  const read = (off) => parseRead(execFileSync("sh", ["-c", READ, "sh", file, String(off)], { encoding: "utf8" }));
  assert.equal(read(0).missing, true);

  const first = assistant("2026-12-11T10:00:00.000Z", [{ type: "text", text: "Größe: see /a/ä.md" }]);
  const tool = assistant("2026-12-11T10:00:01.000Z", [{ type: "tool_use", id: "t", name: "Bash", input: {} }]);
  const second = assistant("2026-12-11T10:00:02.000Z", [{ type: "text", text: "and /b.md" }]);
  writeFileSync(file, `${first}\n${tool}\n${second.slice(0, 40)}`);
  const one = read(0);
  assert.equal(one.home, process.env.HOME);
  assert.deepEqual(one.lines, [first]);
  assert.equal(one.end, Buffer.byteLength(`${first}\n${tool}\n`));

  appendFileSync(file, `${second.slice(40)}\n`);
  const two = read(one.end);
  assert.equal(two.start, one.end);
  assert.deepEqual(two.lines, [second]);
  assert.equal(two.end, Buffer.byteLength(`${first}\n${tool}\n${second}\n`));

  // A shorter file is a new one: it is read from the start.
  writeFileSync(file, `${second}\n`);
  const three = read(two.end);
  assert.equal(three.start, 0);
  assert.deepEqual(three.lines, [second]);
});
