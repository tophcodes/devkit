// The rail at the window's right edge, started from Herdr's shipped sheet-tabs mod (cloned with
// mod.clone from herdr-app 0.1.21). The layout gives it `{ part: "rail" }`. Top to bottom: the
// window buttons where the window draws none of its own, the button that shows a hidden
// sidebar, and the panel buttons (Files, Changes, OpenSpec, Artifacts, Context) that show one of `panel-body`'s
// children in the right panel or hide it. The panel buttons are left out while the view stack
// shows the board, which has no panel. The rail also keeps the sidebar's fold mode and the
// left margin in step, brings the tabs back when the shown tab changes, and restores each
// space's panel when the shown space changes. The project view picker over the panel
// (`repo-picker`) shows only while a repository panel does. With `{ part: "tabs" }` the mod draws
// the session bar over the sheet instead (session-bar.js).
import { View, div, svg } from "gpui-kit";
import { Button, v_flex } from "gpui-base";
import { spaces, checking, run, theme, window, shared, setShared, layout, props } from "herdr";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";
import SessionBar from "./session-bar.js";

// The panel buttons, top to bottom, in two groups divided by a line: the repository's (files,
// version control, OpenSpec changes) above, the session's (shared artifacts, context) below.
const PANELS = [
  { id: "files", label: "Files", icon: "mods/files/file.svg", scope: "repo" },
  { id: "changes", label: "Version control", icon: "mods/changes/changes.svg", scope: "repo" },
  { id: "openspec", label: "Changes", icon: "mods/wb-tabs/openspec.svg", scope: "repo" },
  { id: "artifacts", label: "Shared artifacts", icon: "mods/wb-tabs/artifacts.svg", scope: "session" },
  { id: "context", label: "Context", icon: "mods/context-facey/context.svg", scope: "session" },
];

const showView = child => run("layout.select", { stack: "view", child });

function shownPanel(panel, body) {
  return panel && !panel.hidden ? body?.active ?? null : null;
}

function savedPanels() {
  try {
    const panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    if (panels && typeof panels === "object" && !Array.isArray(panels)) return panels;
  } catch {}
  return {};
}

export default class Rail extends View {
  init(given, cx) {
    // A block can start with empty init props; props() holds the layout's.
    const p = given && Object.keys(given).length ? given : props();
    if (p?.part === "tabs") this.bar = new SessionBar(cx);
  }

  // The board shows until another tab is chosen in the same space, or no space is shown.
  syncView(space, selected, boardShown) {
    const tabChanged = space?.id === this.viewSpace && selected !== this.viewTab;
    this.viewSpace = space?.id;
    this.viewTab = selected;
    if (boardShown && (tabChanged || !space)) showView("tabs-view");
  }

  savePanel(space, value) {
    const panels = savedPanels();
    if (checking() || panels[space] === value) return;
    localStorage.setItem("panels", JSON.stringify({ ...panels, [space]: value }));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, cx => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  syncSidebar(sidebar) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    if (!sidebar) return;

    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the rail's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = savedPanels()[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      if (switching && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.savePanel(space.id, now);
    }
  }

  render(cx) {
    if (this.bar) return this.bar.render(cx);
    const t = theme();
    const space = spaces().find(p => p.active);
    const selected = (space?.tabs ?? []).find(tab => tab.active)?.id;
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    rememberWidth(root, sidebar);
    this.syncSidebar(sidebar);
    // With the sidebar gone the sheet would touch the window's edge: give it a margin.
    const leftMargin = findNode(root, "sheet-left-margin");
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    const boardShown = findNode(root, "view")?.active === "board-view";
    this.syncView(space, selected, boardShown);
    // The welcome writes shared "workspace.panels" and offers only Files and Changes, so OpenSpec, Artifacts and Context are always enabled.
    const enabled = [...new Set([...(shared("workspace.panels") ?? ["files", "changes"]), "openspec", "artifacts", "context"])];
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    // The project view picker on top of the panel serves the repository panels only.
    const picker = findNode(root, "repo-picker");
    const repoPanel = PANELS.find(p => p.id === body?.active)?.scope === "repo";
    if (picker && Boolean(picker.hidden) === repoPanel)
      run(repoPanel ? "layout.show" : "layout.hide", { id: "repo-picker" });

    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, label, action, on = false) => div().id(id).size(28).flex_none().flex().items_center().justify_center()
      .rounded(7).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    const windowIcon = name => svg(`mods/tabs/win-${name}.svg`).size(14);
    const panelButton = p => {
      const on = shownPanel(panel, body) === p.id;
      return button(`panel-${p.id}`, svg(p.icon).size(15), p.label, (_e, cx) => this.choosePanel(space, on ? null : p.id, cx), on);
    };
    return v_flex().id("wb-rail").size_full().pt(9).gap(4).items_center()
      .when(Boolean(w?.buttons), el => el.child(v_flex().gap(4).pb(8).flex_none().items_center()
        .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close")))
        .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize")))
        .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize")))))
      .when(Boolean(sidebar?.hidden), el => el.child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(7)
        .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
        .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
        .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15))))
      .when(!boardShown, el => {
        const shown = PANELS.filter(p => enabled.includes(p.id));
        const repo = shown.filter(p => p.scope === "repo"), session = shown.filter(p => p.scope === "session");
        return el.children(repo.map(panelButton))
          .when(repo.length > 0 && session.length > 0, el => el.child(div().w(20).h(1).my(4).flex_none().bg(t.border)))
          .children(session.map(panelButton));
      });
  }
}
