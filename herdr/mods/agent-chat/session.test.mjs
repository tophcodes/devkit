import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { READ, WRITE, DENIED, runArgs, takeLines, utf8Length, userMessage, promptAnswer, contextRequest, contextRequestId, qualify, sessionKey, sessionDir } from "./session.js";

const relay = new URL("./relay.sh", import.meta.url).pathname;

test("takeLines keeps a partial line for later and counts bytes", () => {
  assert.deepEqual(takeLines('{"a":"ü"}\n{"b":'), { lines: ['{"a":"ü"}'], bytes: 11 });
  assert.deepEqual(takeLines("no newline"), { lines: [], bytes: 0 });
  assert.equal(utf8Length("aü€😀"), 1 + 2 + 3 + 4);
});

test("runArgs starts the relay with the space's labels", () => {
  const args = runArgs({ machine: "vps", folder: "/srv/app", space: "vps/s3", tab: "vps/t9", key: "k1", dir: sessionDir("k1"), relay: "RELAY", argv: ["claude", "-p"] });
  assert.deepEqual(args, ["run", "--bg", "--json", "--no-parent", "--on", "vps", "--cwd", "/srv/app",
    "--label", "herdr.space=s3", "--label", "herdr.tab=t9", "--label", "agent-chat.session=k1",
    "--label", "agent-chat.dir=.cache/agent-chat/k1", "--", "sh", "-c", "RELAY", "agent-chat", ".cache/agent-chat/k1", "claude", "-p"]);
  assert.ok(!runArgs({ machine: null, folder: "", space: "s1", tab: "t1", key: "k", dir: "d", relay: "R" }).includes("--on"));
});

test("addresses and keys", () => {
  assert.equal(qualify("t7", "vps"), "vps/t7");
  assert.equal(qualify("vps/t7", "vps"), "vps/t7");
  assert.equal(qualify("t7", null), "t7");
  assert.equal(sessionKey("vps/t9 x"), "vps_t9_x");
});

const sh = (script, ...args) => spawnSync("sh", ["-c", script, "agent-chat", ...args], { encoding: "utf8" });

// Waits until `ok()` holds, at most two seconds.
async function until(ok) {
  for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(ok());
}

test("the relay bridges the pipe and the output file, and reports a prompt", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agent-chat-"));
  // The session stands in as a program that writes every line it reads back.
  const child = spawn("sh", [relay, dir, "sh", "-c", 'while IFS= read -r l; do printf "%s\\n" "$l"; done'], { detached: true });
  let screen = "";
  child.stdout.on("data", (d) => { screen += d; });
  t.after(() => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* gone */ } rmSync(dir, { recursive: true, force: true }); });
  await until(() => existsSync(join(dir, "in")));

  const first = userMessage("hello");
  assert.equal(sh(WRITE, dir, first).status, 0);
  let got = "";
  await until(() => (got = sh(READ, dir, "0").stdout) !== "");
  const { lines, bytes } = takeLines(got);
  assert.deepEqual(lines, [first]);

  // A permission prompt, then the tool result that follows the answer.
  const prompt = '{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Write"}}';
  sh(WRITE, dir, prompt);
  await until(() => screen.includes("state=blocked"));
  assert.ok(screen.includes("\x1b]7501;state=blocked:app=claude-code:kind=permission\x1b\\"));
  sh(WRITE, dir, '{"type":"user","message":{"content":[]}}');
  await until(() => screen.includes("state=working"));
  assert.ok(screen.includes("\x1b]7501;state=working:app=claude-code\x1b\\"));

  // Reading on from the offset gives only the newer lines.
  const rest = takeLines(sh(READ, dir, String(bytes)).stdout).lines;
  assert.equal(rest[0], prompt);
  assert.equal(rest.length, 2);
});

test("writing before the relay made the pipe fails", () => {
  const dir = mkdtempSync(join(tmpdir(), "agent-chat-"));
  try {
    assert.equal(sh(WRITE, dir, "x").status, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the answer to a permission prompt", () => {
  assert.deepEqual(JSON.parse(promptAnswer("r1", "allow", { a: 1 })), {
    type: "control_response",
    response: { subtype: "success", request_id: "r1", response: { behavior: "allow", updatedInput: { a: 1 } } },
  });
  assert.deepEqual(JSON.parse(promptAnswer("r2", "deny")).response.response, { behavior: "deny", message: DENIED });
});

test("the context request", () => {
  const id = contextRequestId();
  assert.match(id, /^ctx-/);
  assert.deepEqual(JSON.parse(contextRequest(id)), { type: "control_request", request_id: id, request: { subtype: "get_context_usage", detail: "summary" } });
});
