// The session's helix pane, as plain data: how to start it, how to find it again and how to make
// it open another file. Nothing here touches the app, so it runs under `node` (helix.test.mjs).
//
// One hx per session (space) runs in a pane split off the session's agent. It starts with
// HERDR_OPEN naming a handoff file on the session's machine; the helix of the devkit overlay
// (packages/helix) binds alt-f12 to `:open` on that file's content in such an hx, because
// herdr-core cannot type ":". Opening another file writes its path to the handoff file and
// presses esc, then alt-f12. The path reaches `:open` as one argument, so spaces need no quoting.
// The hx terminal carries the label `wb.helix=<space id on its machine>`, which the start command
// sets on itself.

export const LABEL = "wb.helix";

/** The keys that make a running hx open the path in its handoff file. */
export const OPEN_KEYS = ["esc", "alt+f12"];

/** An id without its machine prefix ("fram/s3" -> "s3"): what labels and `hc` on that machine use. */
export const localId = (id) => String(id ?? "").split("/").pop();

/** The machine of a terminal address ("fram/t13" -> "fram"), null for this computer. */
export const machineOfAddress = (address) => {
  const a = String(address ?? "");
  return a.includes("/") ? a.slice(0, a.lastIndexOf("/")) : null;
};

/** The handoff file of a space's hx, on the space's machine. */
export const handoffPath = (spaceId) => `/tmp/herdr-wb-helix-${localId(spaceId).replace(/[^A-Za-z0-9_-]/g, "_")}`;

// $1: the label, $2: the folder hx starts in, $3: the file. hc labels the terminal it runs in
// ($HC_TERMINAL_ID); a failed label leaves hx running unlabelled.
const START = 'hc label "$HC_TERMINAL_ID" "$1" >/dev/null 2>&1; cd "$2" || exit; exec hx "$3"';

/** The argv of a new hx pane: `file` (absolute) open, started in `folder`, labelled for `spaceId`. */
export function startArgv(spaceId, folder, file) {
  return ["env", `HERDR_OPEN=${handoffPath(spaceId)}`, "sh", "-c", START, "wb-helix", `${LABEL}=${localId(spaceId)}`, folder, file];
}

/** Writes a path to a space's handoff file: `exec("sh", handoffArgs(spaceId, file), { on })`. */
export function handoffArgs(spaceId, file) {
  return ["-c", 'printf %s "$2" > "$1"', "handoff", handoffPath(spaceId), file];
}

/** The `hc` arguments that make the hx at `address` open its handoff file, run on its machine. */
export const openKeysArgs = (address) => ["keys", localId(address), ...OPEN_KEYS];

const HX = /(^|\/)\.?hx(-wrapped)?$/;

/** The space's hx among herdr's `terminals()`: live, labelled for the space, on the space's
 *  machine (null: this one) and with hx still in the foreground. Null when none runs. */
export function helixOf(terminals, spaceId, machine) {
  const want = localId(spaceId);
  return terminals.find((t) => t.state === "live" && t.labels?.[LABEL] === want
    && machineOfAddress(t.address) === (machine ?? null)
    && HX.test(t.foreground?.argv?.[0] ?? "hx")) ?? null;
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
