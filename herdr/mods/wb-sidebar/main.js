// The workbench sidebar, one mod with three views chosen by `props().view`:
// - "head": the sidebar's title row with the new-space button; its block drags the window.
// - "tree": each host, under it its spaces, under each space its tabs, under each tab its panes.
//   A click shows that space, tab or pane. A space row's "+" opens the new-tab menu; a host row's
//   "+" opens the picker for that host. The tree publishes the agents in
//   its order with setAgentOrder, so agent.next and agent.prev walk host, space and tab.
// - "new-tab": the menu of a space row's "+" (props `space`): Claude in a terminal, or Claude in
//   the agent-chat view with a session key of its own.
// - "picker": the new-space dialog (props `machine`): recent spaces and a path input. Enter or a
//   click on an entry opens a space there; Enter with nothing picked opens the typed path, and an
//   empty path the host's home folder.
//
// Recent spaces are kept in shared state `wb-sidebar.recent` (`[{machine, folder}]`, newest first):
// the tree adds the folders of the open spaces every 10 seconds, the picker the folder it opens.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, spaces, machines, panes, setAgentOrder, theme, run, props, shared, setShared, openOverlay, closeOverlay, exec, home, window, layout, settings, checking } from "herdr";
import { hostGroups, agentOrder, tabPanes, mergeRecent, filterRecent, resolvePath } from "./tree.js";

const RECENT = "wb-sidebar.recent";
const AGENT = ["claude"];

export function openPicker(machine) {
  openOverlay({ mod: "wb-sidebar", kind: "dialog", width: 560, height: 460, props: { view: "picker", machine: machine ?? null } });
}

function openNewTab(spaceId) {
  openOverlay({ mod: "wb-sidebar", kind: "popup", width: 200, height: 76, props: { view: "new-tab", space: spaceId } });
}

const statusMark = (t, status) => div().w(10).flex_none().text_size(10).text_color(t[status] ?? t.dim).child(status ? "●" : "·");

class Head {
  render() {
    const t = theme();
    const w = window();
    const root = layout();
    // macOS draws its window buttons over the sidebar's top left corner.
    const left = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? (root.traffic_lights[0] + 64) / settings().zoom
      : 14;
    return h_flex().id("root").size_full().pl(left).pr(8).items_center().bg(t.chrome)
      .child(div().flex_1().text_size(13).font_semibold().text_color(t.muted).child("Workbench"))
      .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(13)
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => openPicker(spaces().find((s) => s.active)?.machine ?? null))
        .child("+"));
  }
}

class Tree {
  init(cx) {
    this.hostname = "This computer";
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("hostname", []);
        if (r.code === 0 && r.stdout.trim()) this.hostname = r.stdout.trim();
      } catch {}
      cx.notify();
    });
    this.remember();
    cx.timer.every(10000, () => this.remember());
  }

  remember() {
    const old = shared(RECENT);
    const next = mergeRecent(old, spaces().map((s) => ({ machine: s.machine, folder: s.folder })));
    if (next !== old) setShared(RECENT, next);
  }

  render() {
    const t = theme();
    const allPanes = panes();
    const row = (id, depth, active) => h_flex().id(id).h(26).pl(10 + depth * 14).pr(6).gap(6).items_center().rounded(6)
      .text_size(12.8).bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.muted)
      .hover((s) => s.bg(active ? t.selected : t.hover).text_color(t.foreground));
    const plus = (id, action) => div().id(id).size(20).flex_none().flex().items_center().justify_center().rounded(10)
      .text_color(t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child("+");

    const paneRow = (space, tab, pane, i) => row(`pane-${pane.pane}`, 3, space.active && tab.active && pane.focused)
      .on_click(() => { run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); run("pane.focus", { pane: pane.pane }); })
      .child(statusMark(t, pane.status))
      .child(div().flex_1().min_w(0).truncate().child(pane.name ?? (i === 0 && pane.program?.agent ? pane.program.name : pane.title || pane.program?.name || "Terminal")));
    const tabRows = (space, tab) => [
      row(`tab-${tab.id}`, 2, space.active && tab.active)
        .on_click(() => { run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); })
        .child(statusMark(t, tab.status))
        .child(div().flex_1().min_w(0).truncate().child(tab.name)),
      ...tabPanes(allPanes, tab.id).map((p, i) => paneRow(space, tab, p, i)),
    ];
    const spaceRows = (space) => [
      row(`space-${space.id}`, 1, false)
        .on_click(() => run("space.select", { id: space.id }))
        .child(statusMark(t, space.status))
        .child(div().flex_1().min_w(0).truncate().text_color(space.active ? t.foreground : t.muted).when(space.active, (el) => el.font_semibold()).child(space.name))
        .child(plus(`tab-new-${space.id}`, () => openNewTab(space.id))),
      ...space.tabs.filter((tab) => !tab.settled).flatMap((tab) => tabRows(space, tab)),
    ];
    const hostRows = (group) => [
      h_flex().id(`host-${group.machine ?? "here"}`).h(28).mt(6).pl(10).pr(6).gap(6).items_center()
        .text_size(11).font_semibold().text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child((group.machine ?? this.hostname).toUpperCase()))
        .when(group.layout === "unavailable", (el) => el.child(div().text_color(t.blocked).child("offline")))
        .child(plus(`space-new-${group.machine ?? "here"}`, () => openPicker(group.machine))),
      ...group.spaces.flatMap(spaceRows),
    ];
    const groups = hostGroups(spaces(), machines());
    setAgentOrder(agentOrder(groups, agents()));
    return v_flex().id("root").size_full().min_h(0).bg(t.chrome)
      .child(v_flex().id("hosts").flex_1().min_h(0).px(6).pb(8).overflow_y_scrollbar()
        .children(groups.flatMap(hostRows)));
  }
}

class Picker {
  init(cx) {
    this.machine = props()?.machine ?? null;
    this.at = -1; // the picked entry in the filtered list, -1 for none
    this.home = this.machine ? null : home();
    this.input = InputState.new({ placeholder: "Path, or empty for the home folder" });
    this.input.on("change", (_e, cx) => { this.at = -1; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.confirm(cx));
    this.input.focus();
    this.handle = cx.focus_handle();
    if (this.machine && !checking()) {
      cx.spawn(async (cx) => {
        try {
          // exec on another machine starts in its home folder.
          const r = await exec("pwd", [], { on: this.machine });
          if (r.code === 0) this.home = r.stdout.trim();
        } catch {}
        cx.notify();
      });
    }
  }

  entries() {
    return filterRecent(shared(RECENT) ?? [], this.input.value());
  }

  open(machine, folder) {
    closeOverlay(props().overlay);
    setShared(RECENT, mergeRecent(shared(RECENT), [{ machine, folder }]));
    run("space.new", { machine: machine ?? "", folder });
  }

  confirm() {
    const pick = this.entries()[this.at];
    if (pick) return this.open(pick.machine, pick.folder);
    const typed = this.input.value();
    if (!this.home && (!typed.trim() || typed.trim().startsWith("~"))) return; // the home folder is not known yet
    this.open(this.machine, resolvePath(typed, this.home));
  }

  render() {
    const t = theme();
    const list = this.entries();
    this.at = Math.min(this.at, list.length - 1);
    const host = this.machine ?? "this computer";
    return v_flex().id("picker").track_focus(this.handle).size_full().min_h(0).p(18).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") return closeOverlay(props().overlay);
        if (e.key === "down") this.at = Math.min(this.at + 1, list.length - 1);
        else if (e.key === "up") this.at = Math.max(this.at - 1, -1);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child(`New space on ${host}`))
      .child(h_flex().h(36).flex_none().px(10).items_center().rounded(9).border(1).border_color(t.accent).bg(t.background)
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(div().text_size(11).font_semibold().text_color(t.dim).child("RECENT"))
      .child(v_flex().id("recent").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .children(list.map((r, i) => h_flex().id(`recent-${i}`).h(30).flex_none().px(10).gap(10).items_center().rounded(7)
          .bg(i === this.at ? t.hover : t.popover).hover((s) => s.bg(t.hover))
          .on_click(() => this.open(r.machine, r.folder))
          .child(div().w(90).flex_none().truncate().text_size(11.5).text_color(t.dim).child(r.machine ?? "this computer"))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.folder)))));
  }
}

class NewTab {
  start(args) {
    closeOverlay(props().overlay);
    run("tab.new", { space: props().space, ...args });
  }

  render() {
    const t = theme();
    const item = (id, label, args) => h_flex().id(id).h(30).flex_none().px(10).items_center().rounded(7)
      .text_color(t.foreground).hover((s) => s.bg(t.hover))
      .on_click(() => this.start(args()))
      .child(label);
    // Each chat tab gets a session key of its own, so it starts a new session.
    const chat = () => ({ mod: "agent-chat", props: { session: `chat-${Date.now().toString(36)}`, space: props().space } });
    return v_flex().id("new-tab").size_full().p(6).gap(2).bg(t.popover).text_size(12.8)
      .child(item("claude-terminal", "Claude (terminal)", () => ({ argv: AGENT })))
      .child(item("claude-chat", "Claude (chat)", chat));
  }
}

const VIEWS = { head: Head, tree: Tree, "new-tab": NewTab, picker: Picker };

/** Shows the view `props().view` names; the tree when it names none. */
export default class Sidebar extends View {
  init(_props, cx) {
    this.view = new (VIEWS[props()?.view] ?? Tree)();
    this.view.init?.(cx);
  }

  render(cx) {
    return this.view.render(cx);
  }
}
