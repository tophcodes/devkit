// The right-click menu of a row. Pure: main.js runs its entries with the commands of system.js.

/** The menu of a target: entries `{ id, label, disabled?, tooltip? }` and `{ separator: true }`.
 *  `machine` names the session's machine, null for this one. For a file there, Show in folder is
 *  disabled; Open in default app and Copy file act on a copy fetched into the cache. */
export function menuItems(target, { pinned, machine }) {
  const pin = { id: "pin", label: pinned ? "Unpin" : "Pin" };
  if (/^https?:\/\//.test(target)) {
    return [{ id: "open", label: "Open in browser" }, { id: "copy-path", label: "Copy link" }, { separator: true }, pin];
  }
  const show = { id: "show", label: "Show in folder" };
  return [
    { id: "open", label: "Open" },
    { id: "open-default", label: "Open in default app" },
    machine ? { ...show, disabled: true, tooltip: `On ${machine}` } : show,
    { separator: true },
    { id: "copy-path", label: "Copy path" },
    { id: "copy-file", label: "Copy file" },
    { separator: true },
    pin,
  ];
}
