// The session bar's model, as plain data: the helix buffers file read into pills, and which
// segment is the shown one. Nothing here touches the app, so it runs under `node` (bar.test.mjs).

/** The content of a helix buffers file as `{ current, buffers }`: absolute paths, `current` null
 *  when the focused buffer has no file. Null for a missing or malformed file. */
export function parseBuffers(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || !Array.isArray(value.buffers)) return null;
  const buffers = value.buffers.filter((p) => typeof p === "string" && p);
  return { current: typeof value.current === "string" ? value.current : null, buffers };
}

/** `path` relative to `root` when it lies inside, else as it is. */
export function relativeTo(root, path) {
  const r = String(root ?? "").replace(/\/+$/, "");
  return r && path.startsWith(`${r}/`) ? path.slice(r.length + 1) : path;
}

/** The pills of parseBuffers' result, in helix's buffer order: `{ path, name, tip, current }`
 *  with the file name and, as tip, the path relative to `root` (the folder hx runs in). */
export function pillsOf(parsed, root) {
  return (parsed?.buffers ?? []).map((path) => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1) || path,
    tip: relativeTo(root, path),
    current: path === parsed.current,
  }));
}

/** The tab AGENT stands for: the tab of the space's first agent, else its first tab other than
 *  the helix tab. `space` is a `spaces()` entry, `agents` herdr's agents(). Null without one. */
export function agentTabOf(space, agents, helixTabId) {
  const tabs = space?.tabs ?? [];
  const ofAgent = agents.find((a) => a.space === space?.id && a.tab !== helixTabId
    && tabs.some((t) => t.id === a.tab))?.tab;
  return ofAgent ?? tabs.find((t) => t.id !== helixTabId)?.id ?? null;
}

/** The segment drawn as the shown tab: "files" while the helix tab is shown and has pills,
 *  "agent" while any other tab is, null while the board covers the tabs. */
export function activeSegment({ shownTab, helixTabId, pills, boardShown }) {
  if (boardShown) return null;
  if (helixTabId && shownTab === helixTabId) return pills > 0 ? "files" : null;
  return "agent";
}
