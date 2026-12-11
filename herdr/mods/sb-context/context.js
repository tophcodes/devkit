// What the context segment shows and what its click does. No herdr imports, so it runs under
// `node` (context.test.mjs).
//
// The percent comes from the `claude.context` label claude-statusline sets (the used percent).

import { num } from "./format.js";

export const LABEL = "claude.context";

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

// The right panel and the stack of its panels in the workbench layout, and the panel the
// segment opens: the ids the rail's panel buttons switch.
const PANEL = "panel";
const PANEL_BODY = "panel-body";
const CONTEXT_PANEL = "context";

const findNode = (node, id) =>
  node?.id === id ? node : (node?.children ?? []).reduce((hit, c) => hit ?? findNode(c, id), null);

/**
 * The layout commands, as [name, args] pairs, that toggle the right panel's context panel in the
 * layout tree `root`: hide the panel while it shows the context panel, else select and show it.
 */
export function panelToggle(root) {
  const panel = findNode(root, PANEL);
  const shown = panel && !panel.hidden && findNode(panel, PANEL_BODY)?.active === CONTEXT_PANEL;
  return shown
    ? [["layout.hide", { id: PANEL }]]
    : [["layout.select", { stack: PANEL_BODY, child: CONTEXT_PANEL }], ["layout.show", { id: PANEL }]];
}
