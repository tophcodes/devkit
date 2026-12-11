// The agent of the shown session, as plain data, so it runs under `node` (sb-session's
// agent.test.mjs). A session is a space: panels and status bar segments about "the session's
// agent" follow the agent of the shown space and never one of another space, also while a
// terminal without an agent (hx, a shell) or a mod pane has the focus. sb-session, sb-context,
// context-facey, session-artifacts, cockpit-files and jj-history hold identical copies of this
// file.

/**
 * The agent of `space` among herdr's `agents()`: the focused terminal when it is an agent of the
 * space, else the focused agent (`focus.agent`) when it is in the space, else the first agent
 * whose terminal has no parent (helpers have one), else the first agent. Null when the space has
 * none or no space is shown.
 */
export function shownAgent(space, agents, focus, terminals) {
  if (!space) return null;
  const own = (agents ?? []).filter((a) => a.space === space.id);
  const parent = new Map((terminals ?? []).map((t) => [t.address, t.parent ?? null]));
  const at = (address) => (address ? own.find((a) => a.address === address) : null);
  return at(focus?.terminal) ?? at(focus?.agent) ?? own.find((a) => !parent.get(a.address)) ?? own[0] ?? null;
}
