import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyChat, applyEvent, applyLine, markSent, unmarkSent, toolSummary, toolDetail, answerPrompt, openPrompts, imagePaths, MAX_IMAGES } from "./model.js";
import { rowHeight } from "./estimate.js";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").split("\n").filter(Boolean);

// Plays a fixture. The fixtures were recorded without --replay-user-messages, so each stdin user
// message is applied the way the session echoes it, before the first event of its turn.
// `each(chat, event)` runs after every event.
function play(name, each = () => {}) {
  const chat = emptyChat();
  const sent = fixture(`${name}.stdin.jsonl`).map((l) => JSON.parse(l)).filter((e) => e.type === "user");
  let turnStarts = true;
  for (const line of fixture(`${name}.jsonl`)) {
    const ev = JSON.parse(line);
    if (turnStarts && ev.type === "system" && ev.subtype === "status" && sent.length) {
      const msg = sent.shift();
      applyEvent(chat, { ...msg, uuid: `replay-${sent.length}`, isReplay: true });
      turnStarts = false;
    }
    if (ev.type === "result") turnStarts = true;
    applyLine(chat, line);
    each(chat, ev);
  }
  return chat;
}

const kinds = (chat) => chat.rows.map((r) => r.k);

test("chat: two turns, one bubble per message", () => {
  const chat = play("chat");
  assert.deepEqual(kinds(chat), ["user", "assistant", "user", "assistant"]);
  assert.equal(chat.rows[1].text, "4");
  assert.equal(chat.rows[3].text, Array.from({ length: 40 }, (_v, i) => i + 1).join(","));
  assert.ok(chat.rows.every((r) => !r.streaming && !r.pending));
  assert.equal(chat.busy, false);
  assert.equal(chat.model, "claude-haiku-5-5");
  assert.equal(chat.cwd, "/home/user/probe/work");
});

test("chat: the streamed answer grows one row", () => {
  const seen = [];
  play("chat", (chat, ev) => {
    if (ev.type === "stream_event" && ev.event.type === "content_block_delta") {
      const last = chat.rows.at(-1);
      seen.push({ id: last.id, text: last.text, streaming: last.streaming });
    }
  });
  const second = seen.slice(1);
  assert.equal(second.length, 11);
  assert.equal(new Set(second.map((s) => s.id)).size, 1);
  assert.ok(second.every((s) => s.streaming));
  for (let i = 1; i < second.length; i++) assert.ok(second[i].text.startsWith(second[i - 1].text) && second[i].text.length > second[i - 1].text.length);
  assert.equal(second[0].text, "1,");
});

test("chat: busy from the message until the result", () => {
  const states = [];
  play("chat", (chat, ev) => states.push([ev.type, chat.busy]));
  assert.deepEqual(states.find(([t]) => t === "stream_event"), ["stream_event", true]);
  assert.deepEqual(states.filter(([t]) => t === "result").map(([, b]) => b), [false, false]);
});

test("permission: a tool call, its prompt and its result", () => {
  const chat = play("permission");
  assert.deepEqual(kinds(chat), ["user", "tool", "perm", "assistant"]);
  const [, tool, perm, answer] = chat.rows;
  assert.equal(tool.name, "Write");
  assert.deepEqual(tool.input, { file_path: "/home/user/probe/work/hello.txt", content: "hi\n" });
  assert.equal(tool.done, true);
  assert.equal(tool.error, false);
  assert.match(tool.result, /File created successfully/);
  assert.equal(perm.tool, "Write");
  assert.equal(perm.toolUseId, tool.id);
  assert.equal(perm.answered, true);
  assert.equal(answer.text, "done");
  assert.equal(toolSummary(tool, chat.cwd), "hello.txt");
  assert.match(toolDetail(tool), /```\nhi\n\n```/);
  assert.match(toolDetail(tool), /\*\*Result\*\*/);
});

test("permission: the prompt is open until the tool result", () => {
  const open = [];
  play("permission", (chat) => {
    const p = chat.rows.find((r) => r.k === "perm");
    if (p) open.push(p.answered);
  });
  assert.equal(open[0], false);
  assert.equal(open.at(-1), true);
});

test("permission: the summary shows while the input streams", () => {
  const sums = [];
  play("permission", (chat) => {
    const t = chat.rows.find((r) => r.k === "tool");
    if (t && t.input == null) sums.push(toolSummary(t, chat.cwd));
  });
  assert.ok(sums.includes("hello.txt"), JSON.stringify(sums));
});

test("context: the context answer leaves the conversation alone", () => {
  const chat = play("context");
  assert.deepEqual(kinds(chat), ["user", "assistant"]);
});

test("a sent message is pending until the session echoes it", () => {
  const chat = emptyChat();
  markSent(chat, "hello");
  assert.equal(chat.rows[0].pending, true);
  assert.equal(chat.busy, true);
  applyEvent(chat, { type: "user", message: { role: "user", content: "hello" }, uuid: "u1", isReplay: true });
  assert.equal(chat.rows.length, 1);
  assert.equal(chat.rows[0].pending, undefined);
  assert.equal(chat.rows[0].id, "u1");
  assert.equal(chat.byId.get("u1"), chat.rows[0]);
});

test("a failed write takes the message back", () => {
  const chat = emptyChat();
  markSent(chat, "hello");
  unmarkSent(chat, "hello");
  assert.equal(chat.rows.length, 0);
  assert.equal(chat.busy, false);
});

test("an echo without a pending message is a user row", () => {
  const chat = emptyChat();
  applyEvent(chat, { type: "user", message: { role: "user", content: [{ type: "text", text: "from elsewhere" }] }, uuid: "u2" });
  assert.deepEqual(kinds(chat), ["user"]);
});

test("the end of the session", () => {
  const chat = emptyChat();
  applyLine(chat, '{"type":"agent_chat_exit"}');
  assert.equal(chat.ended, true);
  assert.equal(chat.rows.at(-1).text, "The session ended.");
});

test("a subagent's events stay out", () => {
  const chat = emptyChat();
  assert.equal(applyEvent(chat, { type: "assistant", parent_tool_use_id: "toolu_x", message: { id: "m", content: [{ type: "text", text: "x" }] } }), false);
  assert.equal(chat.rows.length, 0);
});

test("an assistant message without partial events", () => {
  const chat = emptyChat();
  applyEvent(chat, { type: "assistant", uuid: "a1", message: { id: "m1", content: [{ type: "text", text: "one" }, { type: "tool_use", id: "t1", name: "Bash", input: { command: "ls -la\npwd" } }] } });
  assert.deepEqual(kinds(chat), ["assistant", "tool"]);
  assert.equal(toolSummary(chat.rows[1]), "ls -la …");
});

test("an edit opens as a diff", () => {
  const detail = toolDetail({ input: { file_path: "a", old_string: "x", new_string: "y" }, result: null });
  assert.equal(detail, "```diff\n- x\n+ y\n```");
});

test("a result with a fence keeps its own box", () => {
  const detail = toolDetail({ input: {}, result: "```\ncode\n```" });
  assert.match(detail, /````\n```\ncode\n```\n````$/);
});

test("rows get heights, an open tool row a taller one", () => {
  const chat = play("permission");
  const tool = chat.rows[1];
  for (const r of chat.rows) assert.ok(rowHeight(r, 600) > 0);
  assert.ok(rowHeight(tool, 600, true) > rowHeight(tool, 600, false));
});

test("permission: an answer closes the prompt before the tool result", () => {
  let answered = null;
  play("permission", (chat) => {
    const p = chat.rows.find((r) => r.k === "perm");
    if (!p || answered) return;
    assert.deepEqual(openPrompts(chat), [p]);
    answerPrompt(chat, p.id, "deny");
    answered = p;
    assert.equal(p.answered, true);
    assert.equal(p.answer, "deny");
    assert.deepEqual(openPrompts(chat), []);
  });
  assert.ok(answered);
});

test("permission: a prompt of an ended session is not open", () => {
  const chat = emptyChat();
  applyEvent(chat, { type: "control_request", request_id: "r1", request: { subtype: "can_use_tool", tool_name: "Bash", input: {} } });
  assert.equal(openPrompts(chat).length, 1);
  applyLine(chat, '{"type":"agent_chat_exit"}');
  assert.deepEqual(openPrompts(chat), []);
});

test("context: the answer to the context request, without its grid", () => {
  const chat = play("context");
  assert.ok(Array.isArray(chat.context.categories) && chat.context.categories.length > 0);
  assert.equal(chat.context.categories[0].name, "System prompt");
  assert.equal(chat.context.gridRows, undefined);
  assert.equal(typeof chat.context.totalTokens, "number");
});

test("images: absolute paths in a message and images a tool reads", () => {
  assert.deepEqual(imagePaths({ k: "assistant", text: "Saved `/tmp/shot.png` and /tmp/b.JPG, not /tmp/c.txt or shot.png; /tmp/shot.png again." }),
    ["/tmp/shot.png", "/tmp/b.JPG"]);
  assert.deepEqual(imagePaths({ k: "assistant", text: "See /tmp/a.png", streaming: true }), []);
  assert.deepEqual(imagePaths({ k: "tool", name: "Read", input: { file_path: "/srv/x.webp" } }), ["/srv/x.webp"]);
  assert.deepEqual(imagePaths({ k: "tool", name: "Bash", input: { command: "cp /a.png /b.png" } }), []);
  assert.equal(imagePaths({ k: "user", text: Array.from({ length: 9 }, (_v, i) => `/i${i}.png`).join(" ") }).length, MAX_IMAGES);
});

test("images: a row with an image is taller", () => {
  const row = { k: "assistant", text: "See /tmp/a.png", rev: 0 };
  assert.ok(rowHeight(row, 600) > rowHeight({ ...row, text: "See nothing" }, 600));
});

test("each result counts a turn, whatever the order of its keys", () => {
  const chat = play("chat");
  assert.equal(chat.turns, 2);
  applyLine(chat, '{"duration_ms":1,"type":"result","subtype":"success"}');
  assert.equal(chat.turns, 3);
});
