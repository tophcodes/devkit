// The right-click menu of a row and the programs its entries run. Pure: main.js runs the
// commands with exec() on the window's machine. `mac` is true when that machine runs macOS
// (`uname -s` prints Darwin).

/** The `file://` URI of an absolute path, each segment percent-encoded. */
export function fileUri(path) {
  return `file://${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The folder that holds an absolute path. */
export function dirOf(path) {
  const cut = path.replace(/\/+$/, "").lastIndexOf("/");
  return cut > 0 ? path.slice(0, cut) : "/";
}

/** The system's opener for a file or URL as `[command, ...args]`. */
export function openCommand(mac, target) {
  return [mac ? "open" : "xdg-open", target];
}

/** The commands that show a file in the file manager, in the order to try them: each one after
 *  the previous exits non-zero. On Linux the FileManager1 D-Bus call selects the file; xdg-open
 *  on its folder only opens the folder. */
export function revealCommands(mac, path) {
  if (mac) return [["open", "-R", path]];
  return [
    ["dbus-send", "--session", "--print-reply", "--dest=org.freedesktop.FileManager1", "--type=method_call",
      "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems",
      `array:string:${fileUri(path)}`, "string:"],
    ["xdg-open", dirOf(path)],
  ];
}

// AppleScriptObjC writes a file URL to the general pasteboard, as Finder's Copy does.
const MAC_COPY = [
  'use framework "AppKit"',
  "on run argv",
  "set pb to current application's NSPasteboard's generalPasteboard()",
  "pb's clearContents()",
  "pb's writeObjects:{current application's NSURL's fileURLWithPath:(item 1 of argv)}",
  "end run",
];

/** The command that puts the file itself on the clipboard, so it pastes into a file manager or a
 *  chat. On Linux it offers `text/uri-list` through wl-copy, which needs a Wayland session.
 *  wl-copy stays in the background to serve the clipboard with its stderr still open, which
 *  would hold exec()'s pipe open; the command sends that stderr to /dev/null. */
export function copyFileCommand(mac, path) {
  if (mac) return ["osascript", ...MAC_COPY.flatMap((line) => ["-e", line]), path];
  return ["sh", "-c", 'exec wl-copy --type text/uri-list "$1" 2>/dev/null', "sh", `${fileUri(path)}\r\n`];
}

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
