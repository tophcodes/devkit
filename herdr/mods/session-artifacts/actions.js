// The right-click menu of a row. Pure: main.js runs its entries with the commands of system.js.

// Prints what a file is for helix: `missing` when it does not exist, `binary` when its first
// 8 KiB hold a NUL byte, else `text`. $1: the file. Runs on the file's machine.
export const KIND_SCRIPT = `[ -e "$1" ] || { echo missing; exit 0; }
all=$(head -c 8192 "$1" 2>/dev/null | wc -c)
text=$(head -c 8192 "$1" 2>/dev/null | tr -d '\\000' | wc -c)
[ "$all" -eq "$text" ] && echo text || echo binary`;

/** KIND_SCRIPT's output: "text", "binary" or "missing"; null for anything else. */
export function parseKind(stdout) {
  const kind = String(stdout ?? "").trim();
  return ["text", "binary", "missing"].includes(kind) ? kind : null;
}

const HELIX_REASON = { binary: "Binary file", missing: "File not found" };

/** The menu of a target: entries `{ id, label, disabled?, tooltip? }` and `{ separator: true }`.
 *  `machine` names the session's machine, null for this one. For a file there, Show in folder is
 *  disabled; Open in default app and Copy file act on a copy fetched into the cache. `kind` is
 *  parseKind's result for the file, undefined while unknown; the helix entries are enabled for
 *  "text" only. */
export function menuItems(target, { pinned, machine, kind }) {
  const pin = { id: "pin", label: pinned ? "Unpin" : "Pin" };
  if (/^https?:\/\//.test(target)) {
    return [{ id: "open", label: "Open in browser" }, { id: "copy-path", label: "Copy link" }, { separator: true }, pin];
  }
  const show = { id: "show", label: "Show in folder" };
  const helix = kind === "text" ? {}
    : { disabled: true, tooltip: kind === undefined ? "Checking the file…" : HELIX_REASON[kind] ?? "Cannot read the file" };
  return [
    { id: "open", label: "Open" },
    { id: "open-helix", label: "Open in helix", ...helix },
    { id: "open-helix-pane", label: "Open in helix pane", ...helix },
    { id: "open-default", label: "Open in default app" },
    machine ? { ...show, disabled: true, tooltip: `On ${machine}` } : show,
    { separator: true },
    { id: "copy-path", label: "Copy path" },
    { id: "copy-file", label: "Copy file" },
    { separator: true },
    pin,
  ];
}

/** The popup's height for a menu: rows of 30 px and separators of 9 px, each with a 2 px gap,
 *  and 12 px of padding. */
export const menuHeight = (items) => 12 + items.reduce((h, it) => h + (it.separator ? 11 : 32), 0);
