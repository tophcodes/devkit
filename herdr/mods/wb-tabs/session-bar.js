// The session bar over the sheet (`{ part: "tabs" }`): the shown session's tabs as one segmented
// card. AGENT stands for the session's agent tab; after it, while the session's helix tab's
// terminal is live, a horizontally scrolling group holds one pill per buffer that hx has open, named by the
// file and with the path relative to the repository as tooltip. The segment of the shown tab
// takes the sheet's colour and feet, as herdr's sheet-tabs draws the active tab; inside the
// group, the pill of hx's focused buffer is highlighted while the helix tab shows.
//
// A click on AGENT shows the agent tab, a click on a pill shows the helix tab and switches hx to
// that buffer, and the × a pill shows on hover closes that buffer in hx. The pills mirror the
// buffers file the devkit helix writes (helix.js `buffersPath`), read on the session's machine
// while the window is visible: every second, and on a change to its folder on this computer.
import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { agents, exec, panes, readTextFile, run, settings, spaces, terminals, theme, watchFolder, window, layout } from "herdr";
import { CLOSE_KEYS, OPEN_KEYS, TAB, buffersPath, closeArgs, handoffArgs, helixTab, sendKeyArgs } from "./helix.js";
import { activeSegment, agentTabOf, parseBuffers, pillsOf } from "./bar.js";
import { findNode } from "./sidebar.js";

const HEIGHT = 30;
const POLL = 1000;

export default class SessionBar {
  constructor(cx) {
    this.key = null;
    this.text = null;
    this.hovered = null;
    this.scroll = ScrollHandle.new();
    cx.timer.every(POLL, (cx) => {
      if (this.source && !this.watching && window()?.visible) this.read(cx);
    });
  }

  // Starts reading the buffers file `source` names ({ path, on }), null: none to read.
  follow(source, cx) {
    this.watch?.cancel();
    this.watch = null;
    this.watching = false;
    this.source = source;
    this.text = null;
    if (!source) return;
    this.read(cx);
    if (source.on === null) this.watchLocal(source, cx);
  }

  read(cx) {
    const source = this.source;
    cx.spawn(async (cx) => {
      const text = await readTextFile(source.path, { on: source.on }).catch(() => null);
      if (this.source !== source) return;
      if (text === this.text) return;
      this.text = text;
      cx.notify();
    });
  }

  watchLocal(source, cx) {
    const folder = source.path.slice(0, source.path.lastIndexOf("/"));
    cx.spawn(async (cx) => {
      try {
        while (this.source === source) {
          this.watch = watchFolder(folder);
          this.watching = true;
          await this.watch;
          if (this.source === source) this.read(cx);
        }
      } catch {
        // No watch (the folder is gone, or too many watches): the timer reads instead.
        if (this.source === source) this.watching = false;
      }
    });
  }

  // Runs `sh args` on the space's machine (a write to the hx's handoff), then presses `keys` in
  // the hx at `address`.
  async press(space, args, address, keys, cx) {
    const r = await exec("sh", args, { on: space.machine ?? null }).catch(() => null);
    if (r?.code !== 0) return;
    for (const a of sendKeyArgs(address, keys)) run("terminal.send_key", a);
    // Without a folder watch (another machine), read soon instead of on the next tick.
    if (!this.watching) cx.timer.after(100, (cx) => { if (this.source) this.read(cx); });
  }

  render(cx) {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const machine = space?.machine ?? null;
    const helix = space ? helixTab(terminals(), panes(), space.id, machine) : null;
    // The terminal ends with hx, so a live one means its buffers file is current.
    const key = helix ? `${machine ?? ""}\n${space.id}\n${helix.address}` : null;
    if (key !== this.key) {
      this.key = key;
      this.follow(key ? { path: buffersPath(space.id), on: machine } : null, cx);
    }
    // With the sidebar hidden, macOS draws its window buttons over the bar's left end.
    const root = layout(), w = window();
    const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      && findNode(root, "sidebar")?.hidden ? (root.traffic_lights[0] + 64) / settings().zoom : 0;
    // 11 px keeps the first foot clear of the sheet's rounded corner.
    const bar = h_flex().id("wb-session-bar").size_full().min_w(0).pl(Math.max(11, lights)).pr(8).items_end();
    if (!space) return bar;

    const parsed = this.text === null ? null : parseBuffers(this.text);
    const pills = helix ? pillsOf(parsed, helix.folder) : [];
    const shownTab = space.tabs.find((tab) => tab.active)?.id ?? null;
    const boardShown = findNode(root, "view")?.active === "board-view";
    const active = activeSegment({ shownTab, helixTabId: helix?.tab ?? null, pills: pills.length, boardShown });
    const agentTab = agentTabOf(space, agents(), helix?.tab ?? null);
    const agentTabInfo = space.tabs.find((tab) => tab.id === agentTab);

    const stop = (_e, cx) => cx.stop_propagation();
    const showTab = (id) => {
      if (boardShown) run("layout.select", { stack: "view", child: "tabs-view" });
      if (id) run("tab.select", { id });
    };
    const foot = (side) => svg(`mods/wb-tabs/foot-${side}.svg`).size(9).absolute().bottom(0).text_color(t.background);
    // A segment's slot keeps room for the feet, so a segment does not move when it becomes the
    // shown one: then it takes the sheet's colour and rounded top corners, its feet flowing into
    // the sheet.
    const segment = (id, on, body) => h_flex().id(`${id}-slot`).relative().h(HEIGHT).min_w(0).px(9).items_end()
      .child(on ? body.h(HEIGHT).rounded_t(9).bg(t.background) : body)
      .when(on, (el) => el.child(foot("left").left(0)).child(foot("right").right(0)));

    const program = panes().find((p) => p.tab === agentTab && p.program?.agent)?.program;
    const agentOn = active === "agent";
    const agentBody = h_flex().id("agent").h(HEIGHT).flex_none().px(12).gap(7).items_center().text_size(12.5)
      .text_color(agentOn ? t.foreground : t.muted).when(agentOn, (el) => el.font_medium())
      .when(!agentOn, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)))
      .accessibility_label("Show the agent").on_mouse_down("left", stop).on_click(() => showTab(agentTab))
      .when(Boolean(program?.icon), (el) => el.child(program.tint
        ? svg(program.icon).size(14).text_color(agentOn ? t.foreground : t.muted)
        : image(program.icon).size(14)))
      .child("Agent")
      .when(agentTabInfo?.status === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)))
      .when(agentTabInfo?.status === "blocked" || agentTabInfo?.status === "done", (el) => el.child(div().size(6).rounded(3).bg(t[agentTabInfo.status])));

    const filesOn = active === "files";
    const pill = (p, i) => {
      const lit = filesOn && p.current;
      const hovered = this.hovered === p.path;
      return h_flex().id(`pill-${i}`).h(22).pl(9).pr(hovered ? 4 : 9).gap(4).flex_none().items_center().rounded(11)
        .text_size(12).cursor_pointer().tooltip(p.tip).accessibility_label(p.tip)
        .when(lit, (el) => el.bg(t.selected).text_color(t.foreground))
        .when(!lit, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_hover((on, cx) => {
          const next = on ? p.path : this.hovered === p.path ? null : this.hovered;
          if (next !== this.hovered) { this.hovered = next; cx.notify(); }
        })
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          showTab(helix.tab);
          run("pane.focus", { terminal: helix.address });
          cx.spawn(async (cx) => this.press(space, handoffArgs(space.id, p.path, TAB), helix.address, OPEN_KEYS, cx));
        })
        .child(div().max_w(180).truncate().child(p.name))
        .when(hovered, (el) => el.child(div().id(`close-${i}`).size(14).flex_none().flex().items_center().justify_center()
          .rounded(7).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .accessibility_label(`Close ${p.name}`).tooltip(`Close ${p.name}`)
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            cx.spawn(async (cx) => this.press(space, closeArgs(space.id, p.path), helix.address, CLOSE_KEYS, cx));
          })
          .child(svg("mods/pane/close.svg").size(10))));
    };
    const current = pills.findIndex((p) => p.current);
    if (current !== this.scrolledTo) {
      this.scrolledTo = current;
      if (current >= 0) this.scroll.scroll_to_item(current);
    }
    const group = h_flex().id("files").min_w(0).px(4).items_center()
      .when(!filesOn, (el) => el.h(26).mb(2).rounded(13).border(1).border_color(t.border))
      .child(h_flex().id("pills").min_w(0).gap(2).items_center().overflow_x_scroll().track_scroll(this.scroll)
        .children(pills.map(pill)));

    return bar
      .child(segment("agent", agentOn, agentBody).flex_none())
      .when(pills.length > 0, (el) => el.child(segment("files", filesOn, group)));
  }
}
