// The files and URLs the focused Claude Code session sent, for the workbench's right panel. The
// session is the focused agent's; its terminal's `claude.transcript` label (set by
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
// in the browser of this machine. A right click opens a menu with Open and Pin or Unpin.
//
// With props `{ menu: true, ... }` the mod draws that menu as a popup.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, exec, focused, layout, notify, openOverlay, props, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { READ, absolute, ago, display, emptyList, entriesOf, merge, newestFirst, parseRead, pinKey, sessionOf, togglePin } from "./artifacts.js";
import { handleLink } from "./link.js";

const MOD = "session-artifacts";
const PINS = "session-artifacts.pins";
const TRANSCRIPT = "claude.transcript";
const READ_EVERY = 15000;
const ROW = 30;
// The URLs the viewer's mod.json hands it: loopback addresses, which it opens against the
// tailnet name of the terminal's machine.
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])([:/]|$)/;

/** The focused agent as `{ address, machine, transcript, status }`, or null without one. */
function focusedAgent() {
  const address = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
  if (!address) return null;
  const agent = agents().find((a) => a.address === address);
  const term = terminals().find((t) => t.address === address);
  const machine = spaces().find((s) => s.id === agent?.space)?.machine
    ?? (address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null);
  return { address, machine, transcript: term?.labels?.[TRANSCRIPT] || null, status: agent?.status ?? null };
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

let opener = null;

/** Opens a URL in the browser of this machine. */
async function browse(url) {
  if (!opener) opener = (await exec("uname", ["-s"])).stdout.trim() === "Darwin" ? "open" : "xdg-open";
  const r = await exec(opener, [url], { timeout: 10000 });
  if (r.code !== 0) throw new Error(`${opener} ${url}: ${r.stderr.trim() || `exit ${r.code}`}`);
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

  // Follows the focused agent and reads when the block comes into view or the agent's state changes.
  follow(cx) {
    const agent = focusedAgent();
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
    if (!agent) return "No agent in focus";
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
      .on_mouse_down("right", () => openOverlay({
        mod: MOD, kind: "popup", at: "pointer", width: 180, height: 84,
        props: { menu: true, target: entry.target, key: this.sessionKey(), src: { ...src } },
      }))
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

  renderMenu(t) {
    const { target, key, src, overlay } = this.menu;
    const pinned = pinsOf(key).includes(target);
    const item = (id, label, action) => div().id(id).h(30).px(10).flex().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(action).child(label);
    return v_flex().id("menu").size_full().p(6).gap(2).text_size(13).text_color(t.foreground)
      // The popup stays until the viewer answers: closing it first would cancel a remote copy.
      .child(item("open", "Open", (_e, cx) => cx.spawn(async () => {
        await open(target, src);
        closeOverlay(overlay);
      })))
      .child(item("pin", pinned ? "Unpin" : "Pin", () => {
        setShared(PINS, togglePin(shared(PINS), key, target));
        closeOverlay(overlay);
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
