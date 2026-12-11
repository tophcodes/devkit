// The conversation of one headless Claude Code session, built from the stream-json events it
// writes to stdout (fixtures/README.md). Pure (no gpui): the node tests feed it the fixtures.
import { CONTEXT_PREFIX } from "./session.js";
//
// A chat holds `rows` in the order the session emits them:
// - { k: "user", text, pending? }: a user message. The session echoes each message it reads
//   (--replay-user-messages); until then the message is pending.
// - { k: "assistant", text, streaming }: one text block of an answer. Partial events grow it.
// - { k: "tool", name, input, partial, result, done, error }: one tool call and its result.
// - { k: "perm", tool, input, description, toolUseId, answered, answer? }: a permission prompt.
//   `answer` ("allow" or "deny") is set when this view answered it.
// - { k: "status", text }: a line of state, such as a failed turn or the session's end.
// Every row has a stable `id` and a `rev` that grows with each change, for height caches.

export function emptyChat() {
  return {
    rows: [],
    byId: new Map(),
    // `<message id>:<block index>` → row id, for the partial events of a message.
    blocks: new Map(),
    // The message whose partial events arrive now.
    message: null,
    busy: false,
    // How many turns ended (result events).
    turns: 0,
    ended: false,
    model: null,
    cwd: null,
    sessionId: null,
    // The last answer to a context request, without its `gridRows`: the TUI's drawing of the
    // breakdown, larger than the rest of the answer by a factor of twenty.
    context: null,
  };
}

// The permission prompts that wait for an answer, oldest first.
export function openPrompts(chat) {
  return chat.ended ? [] : chat.rows.filter((r) => r.k === "perm" && !r.answered);
}

// Marks a prompt answered by this view; the session's tool result confirms it later.
export function answerPrompt(chat, id, answer) {
  const row = chat.byId.get(id);
  if (row?.k !== "perm" || row.answered) return false;
  row.answered = true;
  row.answer = answer;
  touch(row);
  return true;
}

function add(chat, row) {
  row.rev = 0;
  chat.rows.push(row);
  chat.byId.set(row.id, row);
  return row;
}

function touch(row) {
  row.rev++;
  delete row.detail;
}

let localIds = 0;

// A message the view wrote to the session's stdin and the session has not echoed yet.
export function markSent(chat, text) {
  add(chat, { id: `~sent-${++localIds}`, k: "user", text, pending: true });
  chat.busy = true;
}

// Takes a pending message back after its write failed.
export function unmarkSent(chat, text) {
  const i = chat.rows.findIndex((r) => r.pending && r.text === text);
  if (i < 0) return;
  chat.byId.delete(chat.rows[i].id);
  chat.rows.splice(i, 1);
  chat.busy = chat.rows.some((r) => r.pending);
}

// The text of a message's content: a string, or the text of its text blocks.
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((c) => c?.type === "text").map((c) => c.text ?? "").join("\n");
}

function userEvent(chat, ev) {
  const content = ev.message?.content;
  let changed = false;
  if (Array.isArray(content)) {
    for (const c of content) {
      if (c?.type !== "tool_result") continue;
      const row = chat.byId.get(c.tool_use_id);
      if (row?.k === "tool") {
        row.result = textOf(c.content);
        row.done = true;
        row.error = Boolean(c.is_error);
        touch(row);
        changed = true;
      }
      for (const p of chat.rows) {
        if (p.k === "perm" && !p.answered && p.toolUseId === c.tool_use_id) {
          p.answered = true;
          touch(p);
        }
      }
    }
  }
  const text = textOf(content);
  if (!text) return changed;
  const pending = chat.rows.find((r) => r.pending && r.text === text);
  if (pending) {
    chat.byId.delete(pending.id);
    pending.id = ev.uuid ?? pending.id;
    chat.byId.set(pending.id, pending);
    delete pending.pending;
    touch(pending);
  } else if (!chat.byId.has(ev.uuid)) {
    add(chat, { id: ev.uuid ?? `~user-${++localIds}`, k: "user", text });
  }
  chat.busy = true;
  return true;
}

function streamEvent(chat, ev) {
  const e = ev.event ?? {};
  const mid = ev.api_message_id ?? chat.message;
  switch (e.type) {
    case "message_start":
      chat.message = e.message?.id ?? null;
      chat.busy = true;
      return false;
    case "content_block_start": {
      const b = e.content_block ?? {};
      const key = `${mid}:${e.index}`;
      if (b.type === "text") {
        const row = add(chat, { id: key, k: "assistant", text: b.text ?? "", streaming: true });
        chat.blocks.set(key, row.id);
        return true;
      }
      if (b.type === "tool_use" && b.id) {
        const row = chat.byId.get(b.id) ?? add(chat, { id: b.id, k: "tool", name: b.name, input: null, partial: "", result: null, done: false, error: false });
        chat.blocks.set(key, row.id);
        return true;
      }
      return false;
    }
    case "content_block_delta": {
      const row = chat.byId.get(chat.blocks.get(`${mid}:${e.index}`));
      const d = e.delta ?? {};
      if (row?.k === "assistant" && d.type === "text_delta") row.text += d.text ?? "";
      else if (row?.k === "tool" && d.type === "input_json_delta") row.partial += d.partial_json ?? "";
      else return false;
      touch(row);
      return true;
    }
    case "content_block_stop": {
      const row = chat.byId.get(chat.blocks.get(`${mid}:${e.index}`));
      if (!row) return false;
      if (row.k === "assistant") row.streaming = false;
      if (row.k === "tool" && row.input == null) {
        try { row.input = JSON.parse(row.partial || "{}"); } catch { /* the full message brings it */ }
      }
      touch(row);
      return true;
    }
    default:
      return false;
  }
}

// The whole message of a content block (with partial events, one block per event). It is the
// authority for the text and the input the partial events built.
function assistantEvent(chat, ev) {
  const mid = ev.message?.id;
  const content = Array.isArray(ev.message?.content) ? ev.message.content : [];
  let changed = false;
  content.forEach((c, i) => {
    if (c?.type === "tool_use" && c.id) {
      const row = chat.byId.get(c.id) ?? add(chat, { id: c.id, k: "tool", name: c.name, partial: "", result: null, done: false, error: false });
      row.name = c.name ?? row.name;
      row.input = c.input ?? row.input;
      touch(row);
      changed = true;
    } else if (c?.type === "text") {
      // The open text block of this message, else a row of its own.
      const open = [...chat.blocks.entries()].reverse().find(([k, id]) => k.startsWith(`${mid}:`) && chat.byId.get(id)?.k === "assistant");
      const row = content.length === 1 && open ? chat.byId.get(open[1])
        : chat.byId.get(`${ev.uuid}:${i}`) ?? add(chat, { id: `${ev.uuid}:${i}`, k: "assistant", text: "", streaming: false });
      row.text = c.text ?? "";
      touch(row);
      changed = true;
    }
  });
  return changed;
}

// Applies one event. Returns whether the rows changed.
export function applyEvent(chat, ev) {
  if (!ev || typeof ev !== "object") return false;
  // A subagent's events carry the tool call that started it; the conversation shows the call only.
  if (ev.parent_tool_use_id) return false;
  switch (ev.type) {
    case "system":
      if (ev.subtype === "init") {
        chat.model = ev.model ?? chat.model;
        chat.cwd = ev.cwd ?? chat.cwd;
        chat.sessionId = ev.session_id ?? chat.sessionId;
      }
      return false;
    case "user": return userEvent(chat, ev);
    case "stream_event": return streamEvent(chat, ev);
    case "assistant": return assistantEvent(chat, ev);
    case "control_request": {
      const r = ev.request ?? {};
      if (r.subtype !== "can_use_tool" || chat.byId.has(ev.request_id)) return false;
      add(chat, { id: ev.request_id, k: "perm", tool: r.display_name ?? r.tool_name, input: r.input ?? {}, description: r.description ?? "", toolUseId: r.tool_use_id, answered: false });
      return true;
    }
    case "control_response": {
      const r = ev.response ?? {};
      if (r.subtype !== "success" || !String(r.request_id).startsWith(CONTEXT_PREFIX) || !r.response) return false;
      const { gridRows: _drawing, ...context } = r.response;
      chat.context = context;
      return false;
    }
    case "result": {
      chat.turns++;
      chat.busy = chat.rows.some((r) => r.pending);
      for (const row of chat.rows) if (row.streaming) { row.streaming = false; touch(row); }
      if (ev.is_error) add(chat, { id: ev.uuid ?? `~result-${++localIds}`, k: "status", text: `The turn failed: ${ev.result || ev.subtype || "no reason given"}` });
      return true;
    }
    case "agent_chat_exit":
      chat.ended = true;
      chat.busy = false;
      add(chat, { id: `~exit-${chat.rows.length}`, k: "status", text: "The session ended." });
      return true;
    default:
      return false;
  }
}

// One line of the session's stdout. A line that is not JSON changes nothing.
export function applyLine(chat, line) {
  let ev;
  try { ev = JSON.parse(line); } catch { return false; }
  return applyEvent(chat, ev);
}

// What a tool call works on, in one line: a file (relative to the session's folder), a command,
// a pattern, a URL. While the input still streams, the first of these found in its partial JSON.
const KEYS = ["file_path", "notebook_path", "path", "command", "pattern", "url", "query", "description", "prompt"];
export function toolSummary(row, cwd = null) {
  let value = null;
  if (row.input && typeof row.input === "object") {
    const key = KEYS.find((k) => typeof row.input[k] === "string");
    value = key ? row.input[key] : null;
  } else if (row.partial) {
    const m = new RegExp(`"(?:${KEYS.join("|")})"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`).exec(row.partial);
    if (m) { try { value = JSON.parse(`"${m[1]}"`); } catch { value = m[1]; } }
  }
  if (value == null) return "";
  if (cwd && value.startsWith(cwd + "/")) value = value.slice(cwd.length + 1);
  const line = value.split("\n").find((l) => l.trim()) ?? "";
  return value.trim().includes("\n") ? `${line.trim()} …` : line.trim();
}

// The images a row shows under its content, at most MAX_IMAGES: the absolute paths of image files
// in a message's text, once each, and the image a Read call reads. A streaming message shows none
// until its text is whole, so a path is never taken while it is half written.
export const MAX_IMAGES = 4;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg)$/i;
const IMAGE_PATH = /(?<![\w.~/-])\/[^\s`'"()<>[\]]+\.(?:png|jpe?g|gif|webp|svg)(?![\w])/gi;
export function imagePaths(row) {
  if (row.k === "tool") {
    const p = row.input?.file_path;
    return row.name === "Read" && typeof p === "string" && p.startsWith("/") && IMAGE_FILE.test(p) ? [p] : [];
  }
  if ((row.k !== "user" && row.k !== "assistant") || row.streaming || !row.text) return [];
  return [...new Set(row.text.match(IMAGE_PATH) ?? [])].slice(0, MAX_IMAGES);
}

// The longest result text an open tool row shows.
export const RESULT_MAX = 4000;

// A fence longer than any run of backticks in `text`, so the text cannot close it.
function fence(text) {
  const runs = String(text).match(/`+/g) ?? [];
  return "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
}

function codeBlock(text, lang = "") {
  const f = fence(text);
  return `${f}${lang}\n${text}\n${f}`;
}

// What an open tool row shows, as Markdown: an edit as a diff, a written file as its content, any
// other input as JSON; then the result, cut at RESULT_MAX characters. Kept on the row until it changes.
export function toolDetail(row) {
  if (row.detail != null) return row.detail;
  const input = row.input ?? {};
  const parts = [];
  if (typeof input.old_string === "string" && typeof input.new_string === "string") {
    const lines = (s, mark) => s.split("\n").map((l) => mark + l);
    parts.push(codeBlock([...lines(input.old_string, "- "), ...lines(input.new_string, "+ ")].join("\n"), "diff"));
  } else if (typeof input.content === "string") {
    parts.push(codeBlock(input.content));
  } else {
    parts.push(codeBlock(row.input == null ? row.partial || "" : JSON.stringify(input, null, 2), "json"));
  }
  if (row.result != null) {
    const text = row.result.length > RESULT_MAX ? `${row.result.slice(0, RESULT_MAX)}\n…` : row.result;
    parts.push(row.error ? "**Failed**" : "**Result**", codeBlock(text || "(empty)"));
  }
  row.detail = parts.join("\n\n");
  return row.detail;
}
