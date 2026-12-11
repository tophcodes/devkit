// What the context segment shows. No herdr imports, so it runs under `node` (context.test.mjs).
//
// The total comes from the `claude.context` label claude-statusline sets (the used percent).
// The breakdown comes from shared state `agent-chat.context.<terminal>`, where the agent-chat
// mod keeps a chat-view session's last answer to Claude Code's `get_context_usage` control
// request (fixture: mods/agent-chat/fixtures/context.jsonl).

import { num } from "./format.js";

export const LABEL = "claude.context";
export const breakdownKey = (terminal) => `agent-chat.context.${terminal}`;

/**
 * The agent the segment is about: the focused terminal when it is an agent, or the agent an
 * agent block shows when no terminal has focus (a mod pane). Null otherwise.
 */
export function focusedAgent(focus, agents) {
  const address = focus?.terminal ?? focus?.agent ?? null;
  return address && (agents ?? []).some((a) => a.address === address) ? address : null;
}

/** The used percent from the terminal's `claude.context` label, or null. */
export function contextPercent(terminals, address) {
  return num((terminals ?? []).find((t) => t.address === address)?.labels?.[LABEL]);
}

/**
 * A `get_context_usage` answer as { total, max, percent, rows }, each row
 * { id, name, tokens, kind } in the answer's order; kind is "used", "buffer" or "free".
 * Null when the value holds no categories.
 */
export function breakdown(answer) {
  if (!Array.isArray(answer?.categories)) return null;
  return {
    total: num(answer.totalTokens),
    max: num(answer.maxTokens),
    percent: num(answer.percentage),
    rows: answer.categories
      .filter((c) => c && typeof c.name === "string")
      .map((c) => ({ id: c.id ?? c.name, name: c.name, tokens: num(c.tokens) ?? 0, kind: c.kind ?? "used" })),
  };
}

export const MODEL_LABEL = "claude.model";

/**
 * The model from the terminal's `claude.model` label as { name, id }: the label is JSON with
 * display_name and id; a plain string is the name alone (id null). Null without the label.
 */
export function model(terminals, address) {
  const raw = (terminals ?? []).find((t) => t.address === address)?.labels?.[MODEL_LABEL];
  if (typeof raw !== "string" || !raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object") return v.display_name || v.id ? { name: v.display_name || v.id, id: v.id ?? null } : null;
  } catch {
    // Not JSON: the name alone.
  }
  return { name: raw, id: null };
}
