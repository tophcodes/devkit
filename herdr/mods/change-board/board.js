// What the board shows, from the OpenSpec CLI's output and the agents' labels. Nothing here
// touches the app, so it runs under `node` (board.test.mjs).

/** The sections, top to bottom. `folded` is whether a section starts folded. */
export const SECTIONS = [
  { id: "idea", title: "Idea", folded: false },
  { id: "proposed", title: "Proposed", folded: false },
  { id: "progress", title: "In progress", folded: false },
  { id: "archived", title: "Archived", folded: true },
];

/** Whether the section `id` is folded: the person's choice in `state` (the shared
 *  `change-board.folded`, section id → boolean), else the section's default. */
export function isFolded(state, id) {
  const choice = state?.[id];
  if (typeof choice === "boolean") return choice;
  return SECTIONS.find((c) => c.id === id)?.folded ?? false;
}

const SEPARATOR = "\x1e";

/** One `exec` on the space's machine, run in the space's folder: the CLI finds the
 *  repository's OpenSpec root from there. `list` gives task counts and archived changes,
 *  `status` each open change's schema. The two outputs are separated by an ASCII record
 *  separator. */
export const command = {
  cmd: "sh",
  args: ["-c", `openspec list --all --json; printf '${SEPARATOR}'; openspec status --all --json`],
};

/** Reads the command's output. Returns `{ root, changes }` where `root` is the repository
 *  the CLI found (null outside one) and each change is `{ name, archived, schema,
 *  completed, total }`. `schema` is null for archived changes, which `status` leaves out.
 *  Throws with the CLI's stderr when an output is no JSON. */
export function parse(stdout, stderr = "") {
  const [listText, statusText] = stdout.split(SEPARATOR);
  const fail = (what) => {
    throw new Error(`openspec ${what} gave no JSON${stderr.trim() ? `: ${stderr.trim()}` : ""}`);
  };
  let list, status;
  try { list = JSON.parse(listText); } catch { fail("list"); }
  if (!list?.root) return { root: null, changes: [] };
  try { status = JSON.parse(statusText ?? ""); } catch { fail("status"); }

  const schemas = new Map((status.changes ?? []).map((c) => [c.changeName, c.schemaName ?? null]));
  const changes = (list.changes ?? []).map((c) => ({
    name: c.name,
    archived: Boolean(c.archived),
    schema: schemas.get(c.name) ?? null,
    completed: c.completedTasks ?? 0,
    total: c.totalTasks ?? 0,
  }));
  // A change `status` knows and `list` does not counts as one without tasks.
  const listed = new Set(changes.map((c) => c.name));
  for (const [name, schema] of schemas) {
    if (!listed.has(name)) changes.push({ name, archived: false, schema, completed: 0, total: 0 });
  }
  return { root: list.root.path, changes };
}

/** The column of a change, first match wins: archived, idea (schema `idea`), in progress
 *  (an agent on it or a task done), proposed. */
export function column(change, agentCount) {
  if (change.archived) return "archived";
  if (change.schema === "idea") return "idea";
  if (agentCount > 0 || change.completed > 0) return "progress";
  return "proposed";
}

/** The agents whose `herdr.change` label is set, as `{ ...agent, change }`. `agents` is
 *  herdr's `agents()`, `terminals` its `terminals()`, joined on the address. */
export function labelledAgents(agents, terminals) {
  const labels = new Map(terminals.map((t) => [t.address, t.labels ?? {}]));
  return agents
    .map((a) => ({ ...a, change: labels.get(a.address)?.["herdr.change"] || null }))
    .filter((a) => a.change);
}

/** The board: for each column id, its cards in the CLI's order. A card is the change with
 *  `agents` (those whose change label names it) and `ready` (in progress with every task
 *  done). */
export function board(changes, agents) {
  const out = Object.fromEntries(SECTIONS.map((c) => [c.id, []]));
  for (const change of changes) {
    const on = change.archived ? [] : agents.filter((a) => a.change === change.name);
    const col = column(change, on.length);
    const ready = col === "progress" && change.total > 0 && change.completed === change.total;
    out[col].push({ ...change, agents: on, ready });
  }
  return out;
}

/** The space's folder: the live folder of its first terminal, in tab order, else the
 *  folder it was made in. `space` is one of herdr's `spaces()`, `panes` its `panes()`.
 *  Null means the machine's home. */
export function spaceFolder(space, panes) {
  for (const tab of space.tabs) {
    const pane = panes.find((p) => p.tab === tab.id && p.terminal && p.cwd);
    if (pane) return pane.cwd;
  }
  return space.folder || null;
}
