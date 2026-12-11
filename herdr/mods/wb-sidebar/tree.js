// The sidebar's data: hosts with their spaces, and the recent spaces the new-space picker offers.
// Pure, so node tests can load it.

/** One group per host: this computer first, then every other machine in `machines()` order,
 *  each with its spaces in `spaces()` order. A machine without spaces still gets a group, so a
 *  space can be started there. `machine` is null for this computer. */
export function hostGroups(spaceList, machineList) {
  const names = [null, ...machineList.map((m) => m.name).filter((n) => n !== null)];
  const state = new Map(machineList.map((m) => [m.name, m.layout]));
  return names.map((machine) => ({
    machine,
    layout: state.get(machine) ?? "ready",
    spaces: spaceList.filter((s) => (s.machine ?? null) === machine),
  }));
}

/** The agents' addresses in the sidebar's order: by host and space as `groups` lists them, then
 *  in `agents()` order, which follows tab and pane. Agents of a space no group lists come last. */
export function agentOrder(groups, agentList) {
  const rank = new Map(groups.flatMap((g) => g.spaces).map((s, i) => [s.id, i]));
  const at = (a) => rank.get(a.space) ?? rank.size;
  return agentList
    .map((a, i) => ({ a, i }))
    .sort((x, y) => at(x.a) - at(y.a) || x.i - y.i)
    .map(({ a }) => a.address);
}

/** The panes of a tab, in `panes()` order: the first is the tab's agent. */
export const tabPanes = (paneList, tabId) => paneList.filter((p) => p.tab === tabId);

const same = (a, b) => (a.machine ?? null) === (b.machine ?? null) && a.folder === b.folder;

/** The recent list with `entries` ({machine, folder}) in front, without duplicates or empty
 *  folders, at most `max` long. Returns the old list itself when nothing changes, so a caller
 *  can skip writing it. */
export function mergeRecent(recent, entries, max = 20) {
  const old = Array.isArray(recent) ? recent : [];
  const next = [];
  for (const e of [...entries, ...old]) {
    if (!e?.folder || next.some((n) => same(n, e))) continue;
    next.push({ machine: e.machine ?? null, folder: e.folder });
    if (next.length === max) break;
  }
  const unchanged = next.length === old.length && next.every((n, i) => same(n, old[i]));
  return unchanged ? old : next;
}

/** Recent entries whose folder or machine contains every word of `query`, case-insensitive. */
export function filterRecent(recent, query) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return recent.filter((r) => {
    const hay = `${r.machine ?? ""} ${r.folder}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The folder a typed path stands for: empty means `home`, `~` and `~/x` start at `home`. */
export function resolvePath(typed, home) {
  const path = String(typed ?? "").trim();
  if (!path || path === "~") return home;
  if (path.startsWith("~/")) return `${home.replace(/\/$/, "")}/${path.slice(2)}`;
  return path;
}
