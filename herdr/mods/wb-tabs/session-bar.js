// The session bar over the sheet (`{ part: "tabs" }`): the shown session's tabs, drawn as an
// editor draws its tabs, side by side with a separator after each. The first stands for the
// session's agent tab, named by the agent's model (the `claude.model` label) and marked with the
// agent's icon. After it, while the session's helix tab's terminal is live, a horizontally
// scrolling row holds one tab per buffer that hx has open, with the file type's icon, the file
// name and the path relative to the repository as tooltip. The shown tab takes the sheet's
// colour and an accent line on top: the agent's while any tab but the helix tab shows, the tab
// of hx's focused buffer while the helix tab shows.
//
// A click on the agent's tab shows the agent tab, a click on a file's tab shows the helix tab and
// switches hx to that buffer, and the × on the shown file tab or under the pointer closes that
// buffer in hx. The file tabs mirror the buffers file the devkit helix writes (helix.js
// `buffersPath`), read on the session's machine while the window is visible: every second, and
// on a change to its folder on this computer.
import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { agents, exec, panes, readTextFile, run, settings, spaces, terminals, theme, watchFolder, window, layout } from "herdr";
import { CLOSE_KEYS, OPEN_KEYS, TAB, buffersPath, closeArgs, handoffArgs, helixTab, sendKeyArgs } from "./helix.js";
import { activeSegment, agentName, agentTabOf, fileIcon, parseBuffers, pillsOf } from "./bar.js";
import { findNode } from "./sidebar.js";

const HEIGHT = 34;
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
    // 11 px keeps the first tab clear of the sheet's rounded corner.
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
    // A tab as editors draw them: a rectangle with a separator on its right. The shown one takes
    // the sheet's colour, so it runs on into the sheet below, and an accent line on top.
    const tab = (id, on) => h_flex().id(id).relative().h(HEIGHT).flex_none().gap(6).items_center().text_size(12.5)
      .border_r(1).border_color(t.border)
      .when(on, (el) => el.bg(t.background).text_color(t.foreground)
        .child(div().absolute().top(0).left(0).right(0).h(2).bg(t.accent)))
      .when(!on, (el) => el.text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)));
    const icon = (path, on) => svg(path).size(14).flex_none().text_color(on ? t.foreground : t.muted);

    const agentPane = panes().find((p) => p.tab === agentTab && p.program?.agent);
    const program = agentPane?.program;
    const labels = terminals().find((x) => x.address === agentPane?.terminal)?.labels;
    const name = agentName(labels, program);
    const agentOn = active === "agent";
    const agentEl = tab("agent", agentOn).pl(12).pr(14)
      .tooltip(program?.name ?? "Agent").accessibility_label(`Show the agent (${name})`)
      .on_mouse_down("left", stop).on_click(() => showTab(agentTab))
      .when(Boolean(program?.icon), (el) => el.child(program.tint ? icon(program.icon, agentOn) : image(program.icon).size(14).flex_none()))
      .child(div().max_w(180).truncate().child(name))
      .when(agentTabInfo?.status === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)))
      .when(agentTabInfo?.status === "blocked" || agentTabInfo?.status === "done", (el) => el.child(div().size(6).rounded(3).bg(t[agentTabInfo.status])));

    const filesOn = active === "files";
    const fileEl = (p, i) => {
      const on = filesOn && p.current;
      const hovered = this.hovered === p.path;
      // The close button keeps its room on every tab, so a tab never changes width; it shows on
      // the shown tab and under the pointer.
      const close = div().id(`close-${i}`).size(16).flex_none().flex().items_center().justify_center().rounded(4);
      return tab(`file-${i}`, on).pl(10).pr(6).tooltip(p.tip).accessibility_label(p.tip)
        .on_hover((over, cx) => {
          const next = over ? p.path : this.hovered === p.path ? null : this.hovered;
          if (next !== this.hovered) { this.hovered = next; cx.notify(); }
        })
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          showTab(helix.tab);
          run("pane.focus", { terminal: helix.address });
          cx.spawn(async (cx) => this.press(space, handoffArgs(space.id, p.path, TAB), helix.address, OPEN_KEYS, cx));
        })
        .child(icon(fileIcon(p.name), on))
        .child(div().max_w(180).truncate().child(p.name))
        .child(on || hovered
          ? close.text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .accessibility_label(`Close ${p.name}`).tooltip(`Close ${p.name}`)
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              cx.spawn(async (cx) => this.press(space, closeArgs(space.id, p.path), helix.address, CLOSE_KEYS, cx));
            })
            .child(svg("mods/pane/close.svg").size(10))
          : close);
    };
    // The shown file's tab scrolls into view whenever it or the shown tab changes.
    const current = pills.findIndex((p) => p.current);
    const scrollKey = `${filesOn}\n${current}`;
    if (scrollKey !== this.scrolledTo) {
      this.scrolledTo = scrollKey;
      if (current >= 0) this.scroll.scroll_to_item(current);
    }

    return bar
      .child(agentEl)
      .when(pills.length > 0, (el) => el.child(h_flex().id("files").min_w(0).h(HEIGHT).items_end()
        .overflow_x_scroll().track_scroll(this.scroll).children(pills.map(fileEl))));
  }
}
