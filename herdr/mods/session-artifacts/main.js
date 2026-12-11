// The files and URLs the shown Claude Code session sent, for the workbench's right panel. The
// session is the shown space's agent's (agent.js); its terminal's `claude.transcript` label (set by
// claude-herdr-status) names the transcript on the agent's machine. artifacts.js reads it there
// and takes the file paths and URLs out of the assistant's text; each target shows once, at its
// latest mention, newest first. Pinned targets also show in a group on top. The pins are kept in
// the shared state `session-artifacts.pins`, per machine and Claude session id.
//
// The transcript is read while the block is on screen: from where the last read ended, when the
// block comes into view, when the agent's state changes, and every READ_EVERY ms.
//
// A click opens a target as a Ctrl-click in a terminal of the agent would: a file through the
// file viewer of `mods/remote-links` (link.js, markdown.js and text.js are copies of that mod's
// files), a loopback URL on another machine through the same viewer's URL rule, any other URL
// in the browser of this machine. A right click opens the menu actions.js lays out: for a file
// Open, Open in helix, Open in helix pane, Open in default app, Show in folder, Copy path, Copy
// file and Pin or Unpin; for a URL Open in browser, Copy link and Pin or Unpin. For a file on
// another machine, Open in default app and Copy file act on a copy that link.js fetches into the
// cache, as a Ctrl-click does, and Show in folder is disabled. Copy path copies the path as the
// session sees it.
//
// Open in helix opens the file in the helix tab of the agent's space, Open in helix pane in the
// helix pane beside the agent, as a click in cockpit-files' tree does (helix.js and helixopen.js
// are copies of that mod's files). hx runs on the session's machine, so a remote file opens there
// in place. Both entries are greyed out unless the file is text, which KIND_SCRIPT checks on the
// session's machine when the menu opens; a text or binary result is kept per file.
//
// With props `{ menu: true, ... }` the mod draws that menu as a popup.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, exec, focused, layout, notify, openOverlay, panes, props, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { KIND_SCRIPT, menuHeight, menuItems, parseKind } from "./actions.js";
import { copyFileCommand, dirOf, openCommand, revealCommands } from "./system.js";
import { openInHelixPane, openInHelixTab } from "./helixopen.js";
import { READ, absolute, ago, display, emptyList, entriesOf, merge, newestFirst, parseRead, pinKey, sessionOf, togglePin } from "./artifacts.js";
import { handleLink, localPath } from "./link.js";
import { shownAgent } from "./agent.js";

const MOD = "session-artifacts";
const PINS = "session-artifacts.pins";
const TRANSCRIPT = "claude.transcript";
const READ_EVERY = 15000;
const ROW = 30;
// The URLs the viewer's mod.json hands it: loopback addresses, which it opens against the
// tailnet name of the terminal's machine.
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])([:/]|$)/;

/** The shown session's agent as `{ address, machine, space, folder, transcript, status }`, or
 *  null without one. `folder` is the terminal's `herdr.folder` label, else its pane's folder. */
function sessionAgent() {
  const agent = shownAgent(spaces().find((s) => s.active), agents(), focused(), terminals());
  if (!agent) return null;
  const address = agent.address;
  const term = terminals().find((t) => t.address === address);
  const machine = spaces().find((s) => s.id === agent?.space)?.machine
    ?? (address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null);
  const folder = term?.labels?.["herdr.folder"] || panes().find((p) => p.terminal === address)?.cwd || null;
  return { address, machine, space: agent?.space ?? null, folder, transcript: term?.labels?.[TRANSCRIPT] || null, status: agent?.status ?? null };
}

/** Whether this mod's block is on screen: no ancestor hidden, each stack on the way showing it. */
function onScreen() {
  if (window() && !window().visible) return false;
  const walk = (node) => {
    if (!node || node.hidden) return false;
    if (node.content?.mod === MOD) return true;
    const children = node.type === "stack" ? (node.children ?? []).filter((c) => c.id === node.active) : node.children ?? [];
    return children.some(walk);
  };
  return walk(layout());
}

let mac = null;

/** Whether this machine runs macOS. */
async function onMac() {
  if (mac === null) mac = (await exec("uname", ["-s"])).stdout.trim() === "Darwin";
  return mac;
}

/** Runs `[command, ...args]` on this machine; throws when it exits non-zero. */
async function run([command, ...args]) {
  const r = await exec(command, args, { timeout: 10000 });
  if (r.code !== 0) throw new Error(`${command}: ${r.stderr.trim() || `exit ${r.code}`}`);
}

/** Opens a URL in the browser of this machine. */
async function browse(url) {
  await run(openCommand(await onMac(), url));
}

/** Shows a file of this machine in the file manager through the first command of
 *  revealCommands that succeeds. */
async function reveal(path) {
  const commands = revealCommands(await onMac(), path);
  for (const [i, command] of commands.entries()) {
    try {
      await run(command);
      return;
    } catch (e) {
      if (i === commands.length - 1) throw e;
    }
  }
}

/** Opens a target of the session `src` (`{ address, machine, home }`). */
async function open(target, src) {
  const source = { terminal: src.address, machine: src.machine, cwd: null, pane: null, tab: null, space: null };
  try {
    if (!/^https?:\/\//.test(target)) {
      const path = absolute(target, src.home);
      await handleLink({ link: { kind: "file", raw: path, path }, source });
    } else if (src.machine && LOOPBACK.test(target)) {
      await handleLink({ link: { kind: "url", raw: target, url: target }, source });
    } else {
      await browse(target);
    }
  } catch (e) {
    notify({ title: "Open link", body: String(e?.message ?? e), level: "error" });
  }
}

// What each file is for helix, by `<machine>\n<path>`: "text" or "binary". A missing file is
// asked again next time, as it may appear.
const kinds = new Map();

/** parseKind's result for `path` on `machine` (null: this one), from KIND_SCRIPT run there. */
async function kindOf(machine, path) {
  const key = `${machine ?? ""}\n${path}`;
  if (kinds.has(key)) return kinds.get(key);
  const r = await exec("sh", ["-c", KIND_SCRIPT, "artifact-kind", path], { on: machine, timeout: 10000 });
  const kind = r.code === 0 ? parseKind(r.stdout) : null;
  if (kind === "text" || kind === "binary") kinds.set(key, kind);
  return kind;
}

const pinsOf = (key) => {
  const list = shared(PINS)?.[key];
  return Array.isArray(list) ? list : [];
};

export default class Artifacts extends View {
  init(given, cx) {
    // A popup can start with empty init props; props() holds what openOverlay passed.
    const p = given && Object.keys(given).length ? given : props();
    if (p?.menu) {
      this.menu = p;
      this.kind = undefined;
      if (!/^https?:\/\//.test(p.target) && !checking()) {
        cx.spawn(async (cx) => {
          this.kind = await kindOf(p.src.machine, absolute(p.target, p.src.home)).catch(() => null);
          cx.notify();
        });
      }
      return;
    }
    this.key = undefined;
    this.reset(null);
    this.hover = null;
    cx.timer.every(READ_EVERY, (cx) => {
      if (onScreen()) this.read(cx);
    });
  }

  reset(src) {
    this.src = src;
    this.list = emptyList();
    this.offset = 0;
    this.loaded = false;
    this.error = null;
  }

  // Reads the transcript from the last offset and adds what it holds.
  read(cx) {
    const src = this.src;
    if (!src?.transcript || checking()) return;
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", ["-c", READ, "sh", src.transcript, String(this.offset)], { on: src.machine, timeout: 20000 });
        if (this.src !== src) return;
        if (r.code !== 0) throw new Error(r.stderr.trim() || `exit ${r.code}`);
        const out = parseRead(r.stdout);
        if (out.missing) throw new Error(`${src.transcript} does not exist`);
        if (out.start === 0 && this.offset !== 0) this.list = emptyList();
        src.home = out.home;
        for (const line of out.lines) merge(this.list, entriesOf(line, out.home));
        this.offset = out.end;
        this.loaded = true;
        this.error = null;
      } catch (e) {
        if (this.src === src) this.error = String(e?.message ?? e);
      } finally {
        this.reading = false;
        cx.notify();
        if (this.again) {
          this.again = false;
          this.read(cx);
        }
      }
    });
  }

  // Follows the shown session's agent and reads when the block comes into view or the agent's state changes.
  follow(cx) {
    const agent = sessionAgent();
    const key = agent?.transcript ? `${agent.machine ?? ""}\n${agent.transcript}` : null;
    const shown = onScreen();
    let due = false;
    if (key !== this.key) {
      this.key = key;
      this.reset(key ? { address: agent.address, machine: agent.machine, transcript: agent.transcript, home: null } : null);
      due = true;
    }
    if (agent?.status !== this.agentStatus) {
      this.agentStatus = agent?.status;
      due = true;
    }
    if (shown && !this.shown) due = true;
    this.shown = shown;
    if (due && shown) this.read(cx);
    return agent;
  }

  status(agent) {
    if (!agent) return "No agent in this session";
    if (!agent.transcript) return "The agent has not named its transcript yet; it does on its next prompt";
    if (this.error) return this.error;
    if (!this.loaded) return "Reading the transcript…";
    return null;
  }

  sessionKey() {
    return pinKey(this.src.machine, sessionOf(this.src.transcript));
  }

  togglePin(target) {
    const key = this.sessionKey();
    setShared(PINS, togglePin(shared(PINS), key, target));
  }

  row(id, entry, pinned, now, t) {
    const d = display(entry.target, this.src.home);
    const hovered = this.hover === id;
    const src = this.src;
    return h_flex().id(id).h(ROW).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_hover((on, cx) => {
        if (on) this.hover = id;
        else if (this.hover === id) this.hover = null;
        cx.notify();
      })
      .on_click((_e, cx) => cx.spawn(async () => open(entry.target, src)))
      .on_mouse_down("right", () => {
        const agent = sessionAgent();
        openOverlay({
          mod: MOD, kind: "popup", at: "pointer", width: 200,
          height: menuHeight(menuItems(entry.target, { pinned, machine: src.machine, kind: "text" })),
          props: { menu: true, target: entry.target, key: this.sessionKey(), src: { ...src, space: agent?.space, folder: agent?.folder } },
        });
      })
      .child(svg(entry.kind === "url" ? `mods/${MOD}/globe.svg` : "mods/files/file.svg").size(14).flex_none().text_color(t.muted))
      .child(h_flex().flex_1().min_w(0).overflow_hidden()
        .when(Boolean(d.dir), (el) => el.child(div().flex_shrink_1().min_w(0).truncate().text_color(t.dim).child(d.dir)))
        .child(div().flex_shrink_0().max_w_full().truncate().font_medium().child(d.name))
        .when(Boolean(d.tail), (el) => el.child(div().flex_shrink_1().min_w(0).truncate().text_color(t.dim).child(d.tail))))
      .when(entry.at != null, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(ago(entry.at, now))))
      .child(div().id(`${id}-pin`).flex_none().size(20).flex().items_center().justify_center().rounded(4)
        .when(!pinned && !hovered, (el) => el.invisible())
        .text_color(pinned ? t.accent : t.muted).hover((s) => s.bg(t.selected).text_color(t.foreground))
        .tooltip(pinned ? "Unpin" : "Pin").accessibility_label(pinned ? "Unpin" : "Pin")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.togglePin(entry.target);
        })
        .child(svg("mods/workspace-chrome/pin.svg").size(13)));
  }

  heading(text, t) {
    return div().flex_none().px(8).pt(8).pb(4).text_size(11).font_medium().text_color(t.muted).child(text);
  }

  // Runs a menu entry. The popup stays until the entry is done: closing it first would cancel a
  // remote copy.
  async act(id, cx) {
    const { target, key, src, overlay } = this.menu;
    const path = absolute(target, src.home);
    try {
      if (id === "open") await open(target, src);
      else if (id === "open-helix") await openInHelixTab(src.space, src.machine, src.folder ?? dirOf(path), path, cx);
      else if (id === "open-helix-pane") await openInHelixPane(src.space, src.machine, src.folder ?? dirOf(path), path, cx);
      else if (id === "open-default") await run(openCommand(await onMac(), await localPath(src.machine, path)));
      else if (id === "show") await reveal(path);
      else if (id === "copy-path") {
        cx.write_to_clipboard(path);
        notify({ title: "Copied", body: path, level: "success", timeout: 2000 });
      } else if (id === "copy-file") {
        await run(copyFileCommand(await onMac(), await localPath(src.machine, path)));
        notify({ title: "Copied file", body: path, level: "success", timeout: 2000 });
      } else if (id === "pin") setShared(PINS, togglePin(shared(PINS), key, target));
    } catch (e) {
      notify({ title: "Artifacts", body: String(e?.message ?? e), level: "error" });
    }
    closeOverlay(overlay);
  }

  renderMenu(t) {
    const { target, key, src } = this.menu;
    const items = menuItems(target, { pinned: pinsOf(key).includes(target), machine: src.machine, kind: this.kind });
    return v_flex().id("menu").size_full().p(6).gap(2).text_size(13).text_color(t.foreground)
      .children(items.map((it, i) => {
        if (it.separator) return div().id(`sep-${i}`).flex_none().mx(7).my(4).h(1).bg(t.border);
        const el = div().id(it.id).h(30).flex_none().px(10).flex().items_center().rounded(6).child(it.label);
        if (it.disabled) return el.text_color(t.dim).tooltip(it.tooltip);
        return el.cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => cx.spawn(async (cx) => this.act(it.id, cx)));
      }));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.renderMenu(t);
    const agent = this.follow(cx);
    const status = this.status(agent);
    const entries = this.src ? newestFirst(this.list) : [];
    const pins = this.src ? pinsOf(this.sessionKey()) : [];
    const pinned = new Set(pins);
    // Pinned targets the transcript has not given yet (it is still being read) keep their place.
    const pinnedRows = [...entries.filter((e) => pinned.has(e.target)),
      ...pins.filter((p) => !this.list.byTarget.has(p)).map((target) => ({ target, kind: /^https?:\/\//.test(target) ? "url" : "file", at: null }))];
    const now = Date.now();
    const where = this.src ? `${this.src.machine ? `${this.src.machine} · ` : ""}${sessionOf(this.src.transcript).slice(0, 8)}` : "";
    return v_flex().id("session-artifacts").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
        .child(div().flex_none().font_medium().child("Artifacts"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(where))
        .when(entries.length > 0, (el) => el.child(div().flex_none().text_color(t.dim).child(String(entries.length)))))
      .child(v_flex().id("artifacts-list").flex_1().min_h(0).overflow_y_scrollbar().p(6)
        .when(pinnedRows.length > 0, (el) => el
          .child(this.heading("Pinned", t))
          .children(pinnedRows.map((e, i) => this.row(`p-${i}`, e, true, now, t)))
          .child(this.heading("All", t)))
        .children(entries.map((e, i) => this.row(`a-${i}`, e, pinned.has(e.target), now, t)))
        .when(Boolean(status) || (!entries.length && !pinnedRows.length), (el) => el.child(div().p(8).text_size(12)
          .text_color(this.error ? t.ansi1 : t.dim).child(status ?? "No files or links sent yet"))));
  }
}
