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

// File-type icons from herdr's program icons (`icons/`), by extension or by whole file name.
const ICON_BY_EXT = {
  nix: "nix", js: "node", mjs: "node", cjs: "node", ts: "tsc", mts: "tsc", tsx: "tsc", py: "python",
  rs: "cargo", go: "go", rb: "ruby", lua: "lua", sh: "shell", bash: "shell", zsh: "shell", fish: "shell",
  java: "java", kt: "kotlin", swift: "swift", zig: "zig", dart: "dart", php: "php", scala: "scala",
  ex: "iex", exs: "iex", erl: "erl", hs: "ghci", ml: "ocaml", jl: "julia", r: "r", pl: "perl",
  tf: "terraform", ipynb: "jupyter", sql: "sqlite3", astro: "astro", prisma: "prisma",
};
const ICON_BY_NAME = {
  dockerfile: "docker", makefile: "make", "cargo.toml": "cargo", "cargo.lock": "cargo",
  "package.json": "npm", "flake.lock": "nix", "go.mod": "go", "gemfile": "ruby",
};

/** The icon of a file named `name`: a herdr program icon when one fits its type, else the
 *  generic file icon. */
export function fileIcon(name) {
  const lower = String(name ?? "").toLowerCase();
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  const key = ICON_BY_NAME[lower] ?? ICON_BY_EXT[ext];
  return key ? `icons/${key}.svg` : "mods/files/file.svg";
}

/** The agent tab's name: the display name in the agent terminal's `claude.model` label (JSON
 *  the claude statusline sets), else the program's name, else "Agent". */
export function agentName(labels, program) {
  try {
    const model = JSON.parse(labels?.["claude.model"] ?? "null");
    if (typeof model?.display_name === "string" && model.display_name) return model.display_name;
  } catch {
    // A malformed label falls back to the program.
  }
  return program?.name || "Agent";
}
