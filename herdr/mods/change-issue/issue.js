// What the change-issue dialog shows, read from a change's files and the OpenSpec CLI's
// output. Nothing here touches the app, so it runs under `node` (issue.test.mjs).

/** The change's folder: `<root>/openspec/changes/<change>`, or under `archive/` for an
 *  archived change (whose name carries the archive date). */
export function changeDir(root, change, archived) {
  return `${root}/openspec/changes/${archived ? "archive/" : ""}${change}`;
}

const ITEM = /^\s*[-*] \[([ xX])\]\s+(.*)$/;

/** Reads tasks.md into `{ groups, done, total }`. A group is `{ title, items }`, one per
 *  `##` heading in file order; items above the first such heading form a group with a null
 *  title, left out when it has none. An item is a `- [ ]` or `- [x]` line as
 *  `{ done, text }`. */
export function parseTasks(text) {
  const groups = [{ title: null, items: [] }];
  for (const line of (text ?? "").split(/\r?\n/)) {
    const heading = /^##\s+(.*)$/.exec(line);
    if (heading) { groups.push({ title: heading[1].trim(), items: [] }); continue; }
    const item = ITEM.exec(line);
    if (item) groups.at(-1).items.push({ done: item[1] !== " ", text: item[2].trim() });
  }
  if (!groups[0].items.length) groups.shift();
  const items = groups.flatMap((g) => g.items);
  return { groups, done: items.filter((i) => i.done).length, total: items.length };
}

/** Reads `.openspec.yaml`'s top-level `schema` and `created` as strings, null when absent. */
export function parseMeta(text) {
  const out = { schema: null, created: null };
  for (const line of (text ?? "").split(/\r?\n/)) {
    const m = /^(schema|created):\s*(.*?)\s*$/.exec(line);
    if (m && m[2]) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

/** The spec deltas among `files` (paths relative to the change's folder, as `find .`
 *  prints them): `{ cap, path }` for each `specs/<cap>/spec.md`, sorted by capability. */
export function specDeltas(files) {
  return files
    .map((f) => f.replace(/^\.\//, ""))
    .map((path) => ({ path, m: /^specs\/(.+)\/spec\.md$/.exec(path) }))
    .filter(({ m }) => m)
    .map(({ path, m }) => ({ cap: m[1], path }))
    .sort((a, b) => a.cap.localeCompare(b.cap));
}

/** The artifacts present, in the order idea, proposal, design, specs/<cap>…, tasks.
 *  `status` is `openspec status --change <c> --json` parsed, or null (an archived change,
 *  or a CLI that failed): then the files decide. With it, an artifact counts when its
 *  status is `done`, and the spec capabilities come from its existing output paths. */
export function artifacts(files, status) {
  const rel = new Set(files.map((f) => f.replace(/^\.\//, "")));
  const specs = specDeltas(files).map((s) => `specs/${s.cap}`);
  if (!status?.artifacts) {
    return [
      ...["idea", "proposal", "design"].filter((a) => rel.has(`${a}.md`)),
      ...specs,
      ...(rel.has("tasks.md") ? ["tasks"] : []),
    ];
  }
  const done = new Set(status.artifacts.filter((a) => a.status === "done").map((a) => a.id));
  const caps = (status.artifactPaths?.specs?.existingOutputPaths ?? [])
    .map((p) => /\/specs\/(.+)\/spec\.md$/.exec(p)?.[1])
    .filter(Boolean)
    .sort()
    .map((cap) => `specs/${cap}`);
  return [
    ...["idea", "proposal", "design"].filter((a) => done.has(a)),
    ...(done.has("specs") ? caps : []),
    ...(done.has("tasks") ? ["tasks"] : []),
  ];
}

/** The change's stage, by the rule change-board sorts its cards with: archived, idea
 *  (schema `idea`), ready to archive (every task done), in progress (an agent on it or a
 *  task done), proposed. Returns one of those ids: `archived`, `idea`, `ready`, `progress`,
 *  `proposed`. */
export function stage({ archived, schema, done, total, agents }) {
  if (archived) return "archived";
  if (schema === "idea") return "idea";
  if (agents > 0 || done > 0) return total > 0 && done === total ? "ready" : "progress";
  return "proposed";
}

/** The agents whose `herdr.change` label names `change`. `agents` is herdr's `agents()`,
 *  `terminals` its `terminals()`, joined on the address. */
export function agentsOn(change, agents, terminals) {
  const labels = new Map(terminals.map((t) => [t.address, t.labels ?? {}]));
  return agents.filter((a) => labels.get(a.address)?.["herdr.change"] === change);
}
