// The agent monitor's pure parts: reading the agent labels and counting declared tasks.
// Nothing here talks to herdr, so node tests load it directly.

/** How urgent a status is, most urgent first; herdr ranks a space's status the same way. */
const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };

/** `herdr.tasks` (`<change>:<id>,<id>,...`) as `{ change, ids }`, or null when the label is
 *  missing or names no change or no task. A change name holds no ":", so the value splits
 *  at its first ":" and then at ",". */
export function parseTasks(value) {
  if (!value) return null;
  const cut = value.indexOf(":");
  if (cut <= 0) return null;
  const change = value.slice(0, cut).trim();
  const ids = value.slice(cut + 1).split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length ? { change, ids: [...new Set(ids)] } : null;
}

/** `herdr.touched` (change names joined by ":") as a list. */
export function parseTouched(value) {
  return value ? value.split(":").map((n) => n.trim()).filter(Boolean) : [];
}

/** Where the change's tasks.md lies on the agent's machine. */
export const tasksPath = (folder, change) => `${folder.replace(/\/+$/, "")}/openspec/changes/${change}/tasks.md`;

/** Task id -> checked, from the checkbox lines (`- [x] 2.1 ...`) of a tasks.md. */
export function checkboxes(text) {
  const marks = new Map();
  for (const line of text.split("\n")) {
    const m = /^\s*[-*] \[([ xX])\] (\d+(?:\.\d+)*)(?:\s|$)/.exec(line);
    if (m) marks.set(m[2], m[1] !== " ");
  }
  return marks;
}

/** `{ done, total }` over the declared ids. An id missing from the text counts as open. */
export function progress(text, ids) {
  const marks = checkboxes(text);
  return { done: ids.filter((id) => marks.get(id) === true).length, total: ids.length };
}

/** The agents with waiting ones first, then done, working and idle; model order within each. */
export function ordered(list) {
  return list.map((a, i) => [a, i])
    .sort(([a, i], [b, j]) => (RANK[a.status] ?? 4) - (RANK[b.status] ?? 4) || i - j)
    .map(([a]) => a);
}

/** What a row says about an agent's state. */
export const STATE_WORDS = { blocked: "waits for you", done: "done", working: "working", idle: "idle" };
