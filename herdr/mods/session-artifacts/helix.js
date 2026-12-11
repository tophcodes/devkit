// The session's helix, as plain data: how to start it, how to find it again and how to make it
// open or close a file. Nothing here touches the app, so it runs under `node` (helix.test.mjs).
//
// A session (space) has up to two hx: one in a tab of its own (TAB) and one in a pane split off
// the session's agent (PANE). Each starts with HERDR_OPEN naming its handoff file on the session's
// machine; the helix of the devkit overlay (packages/helix) binds alt-f12 to `:open` on that
// file's content in such an hx, because herdr-core cannot type ":". Opening another file writes
// its path to the handoff file and presses escape, then alt-f12. The path reaches `:open` as one
// argument, so spaces need no quoting. Closing one writes its path to `<handoff>.close` and
// presses escape, then alt-f8. The keys go through the app (`terminal.send_key`), which needs no
// process on the terminal's machine. Such an hx also keeps its open buffers in
// `<handoff>.buffers`, and writes that file as soon as it shows its first file.
// The hx terminal carries the label `<place label>=<space id on its machine>`, which the start
// command sets on itself.

export const LABEL = "wb.helix";

/** An id as a file name. */
const safe = (id) => localId(id).replace(/[^A-Za-z0-9_-]/g, "_");

/** Where a session's hx runs: its label and its handoff file. The tab's handoff lies in a folder
 *  of its own, so a window can watch its buffers file without watching all of /tmp. */
export const PANE = { label: LABEL, handoff: (spaceId) => `/tmp/herdr-wb-helix-${safe(spaceId)}` };
export const TAB = { label: "wb.helix-tab", handoff: (spaceId) => `/tmp/herdr-wb-helix-tab-${safe(spaceId)}/open` };

/** The name of a session's helix tab. */
export const TAB_NAME = "helix";

/** The keys (keys.json syntax) that make a running hx open the path in its handoff file. */
export const OPEN_KEYS = ["escape", "alt-f12"];

/** The keys (keys.json syntax) that make a running hx close the buffer of the path in
 *  `<handoff>.close`. */
export const CLOSE_KEYS = ["escape", "alt-f8"];

/** An id without its machine prefix ("fram/s3" -> "s3"): what labels and `hc` on that machine use. */
export const localId = (id) => String(id ?? "").split("/").pop();

/** The machine of a terminal address ("fram/t13" -> "fram"), null for this computer. */
export const machineOfAddress = (address) => {
  const a = String(address ?? "");
  return a.includes("/") ? a.slice(0, a.lastIndexOf("/")) : null;
};

/** The handoff file of a space's hx in `place`, on the space's machine. */
export const handoffPath = (spaceId, place = PANE) => place.handoff(spaceId);

/** The file a space's hx in `place` lists its open buffers in. */
export const buffersPath = (spaceId, place = TAB) => `${handoffPath(spaceId, place)}.buffers`;

// $1: the label, $2: the folder hx starts in, $3: the file. hc labels the terminal it runs in
// ($HC_TERMINAL_ID); a failed label leaves hx running unlabelled. herdr runs a new tab's or
// pane's argv in the person's shell and keeps that shell once the argv ends, so after hx the
// script ends its own terminal, and with it the tab or pane. That shell (fish -c) runs the argv
// in its own process group, which the core reports as the terminal's foreground program; `set -m`
// gives hx a group of its own that holds the terminal, so the foreground program is hx while it
// runs, which is how the mods tell a running hx (`running`).
const START = 'set -m; hc label "$HC_TERMINAL_ID" "$1" >/dev/null 2>&1; cd "$2" || exit; hx "$3"; hc kill "$HC_TERMINAL_ID" >/dev/null 2>&1';

/** The argv of a new hx in `place`: `file` (absolute) open, started in `folder`, labelled for
 *  `spaceId`. */
export function startArgv(spaceId, folder, file, place = PANE) {
  return ["env", `HERDR_OPEN=${handoffPath(spaceId, place)}`, "sh", "-c", START, "wb-helix", `${place.label}=${localId(spaceId)}`, folder, file];
}

/** The arguments of `tab.new` for a space's helix tab, `file` open, started in `folder`. */
export const tabNewArgs = (spaceId, folder, file) =>
  ({ space: spaceId, name: TAB_NAME, folder, argv: startArgv(spaceId, folder, file, TAB) });

// $1: the file, $2: the text; the file's folder is made first.
const WRITE = 'mkdir -p "$(dirname "$1")" && printf %s "$2" > "$1"';

/** Writes a path to a space's handoff file: `exec("sh", handoffArgs(spaceId, file), { on })`. */
export function handoffArgs(spaceId, file, place = PANE) {
  return ["-c", WRITE, "handoff", handoffPath(spaceId, place), file];
}

/** Writes the path whose buffer the hx is to close: `exec("sh", closeArgs(spaceId, file), { on })`. */
export function closeArgs(spaceId, file, place = TAB) {
  return ["-c", WRITE, "handoff", `${handoffPath(spaceId, place)}.close`, file];
}

/** The `terminal.send_key` arguments that press `keys` in the terminal at `address`, in order:
 *  `for (const a of sendKeyArgs(address, OPEN_KEYS)) run("terminal.send_key", a)`. */
export const sendKeyArgs = (address, keys) => keys.map((key) => ({ keys: key, terminal: address }));

const HX = /(^|\/)\.?hx(-wrapped)?$/;

const labelled = (t, spaceId, machine, place) => t.state === "live" && t.labels?.[place.label] === localId(spaceId)
  && machineOfAddress(t.address) === (machine ?? null);
const running = (t) => HX.test(t.foreground?.argv?.[0] ?? "hx");
const newestFirst = (a, b) => (b.created_ms ?? 0) - (a.created_ms ?? 0);

/** The space's hx in `place` among herdr's `terminals()`: live, labelled for the space, on the
 *  space's machine (null: this one) and with hx still in the foreground; the newest of several.
 *  Null when none runs. */
export function helixOf(terminals, spaceId, machine, place = PANE) {
  return terminals.filter((t) => labelled(t, spaceId, machine, place) && running(t)).sort(newestFirst)[0] ?? null;
}

/** The space's helix tab: `{ address, tab, folder, running }` from herdr's `terminals()`, `running`
 *  false once hx has exited there and a shell took over. The tab is the terminal's `herdr.tab`
 *  label (prefixed with the machine, as `spaces()` names remote tabs), else its pane's tab in
 *  `panes()`. Of several, the newest with hx running counts, else the newest. Null without one. */
export function helixTab(terminals, panes, spaceId, machine) {
  const all = terminals.filter((t) => labelled(t, spaceId, machine, TAB)).sort(newestFirst);
  const t = all.find(running) ?? all[0];
  if (!t) return null;
  const label = t.labels["herdr.tab"];
  const tab = label ? (machine ? `${machine}/${label}` : label) : panes.find((p) => p.terminal === t.address)?.tab;
  if (!tab) return null;
  return { address: t.address, tab, folder: t.cwd ?? null, running: running(t) };
}

/** The pane a new hx splits off: the pane of the space's agent in its shown tab, else of any
 *  agent of the space, else the shown tab's first terminal pane. `space` is a `spaces()` entry;
 *  `agents` and `panes` are herdr's values. Null when the space has none. */
export function anchorPane(space, agents, panes) {
  if (!space) return null;
  const tab = space.tabs?.find((t) => t.active)?.id ?? null;
  const ofAgent = (a) => panes.find((p) => p.terminal === a.address) ?? null;
  const mine = agents.filter((a) => a.space === space.id);
  return mine.filter((a) => a.tab === tab).map(ofAgent).find(Boolean)
    ?? mine.map(ofAgent).find(Boolean)
    ?? panes.find((p) => p.tab === tab && p.terminal)
    ?? null;
}

/** Where the diff of `path` (relative to the repository root) is written for the space's hx:
 *  a folder per request (`stamp`), so hx loads the new diff instead of showing a buffer it
 *  already holds for the same file. */
export const diffPath = (spaceId, path, stamp) => `${handoffPath(spaceId)}.diffs/${stamp}/${path}.diff`;

// $1: the folder all diffs live in, emptied first, $2: the file to write, then the command whose
// output it gets.
const WRITE_DIFF = 'dir=$1 out=$2; shift 2; rm -rf "$dir" && mkdir -p "$(dirname "$out")" && "$@" > "$out"';

/** The command that writes the output of `diff` (`{ cmd, args }`, from patch.js) to
 *  diffPath(spaceId, path, stamp), as `{ cmd, args }` to run on the repository's machine. */
export function writeDiffCommand(spaceId, path, stamp, diff) {
  return { cmd: "sh", args: ["-c", WRITE_DIFF, "wb-helix-diff", `${handoffPath(spaceId)}.diffs`, diffPath(spaceId, path, stamp), diff.cmd, ...diff.args] };
}
