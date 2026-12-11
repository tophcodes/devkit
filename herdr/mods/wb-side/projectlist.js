// The registered projects under the sessions, and the dialog that adds or edits one. A project
// row shows its mark, name, GitHub link, machine and how many sessions work in it. A click
// shows the project's board in the main area, a right-click opens its menu (edit, remove).
// Projects live in shared `wb.projects` as `{ id, name, machine, folder, color, icon }`; the
// colour is a theme key, so it follows the theme.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, closeOverlay, exec, layout, openOverlay, props, run, setShared, shared, window } from "herdr";
import { Lookups, PROJECTS, projects } from "./lookups.js";
import { basename, projectFrom } from "./projects.js";
import { PROJECT_BOARD, coreMachines, hostLabel, projectMark } from "./spaces.js";
import { findNode } from "./sidebar.js";

/** The swatches the dialog offers: the theme's ansi colours without black, white and greys. */
export const SWATCHES = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14].map((n) => `ansi${n}`);

/** Opens the project dialog: a new project, or the one with id `project`. */
export function openProjectDialog(project = null) {
  openOverlay({ mod: "wb-side", kind: "dialog", width: 400, props: { dialog: "project", project } });
}

/** Removes a project. */
export function removeProject(id) {
  setShared(PROJECTS, projects().filter((p) => p.id !== id));
  if (shared(PROJECT_BOARD)?.project === id) setShared(PROJECT_BOARD, null);
}

const expandHome = (folder, home) => !folder || folder === "~" ? home || null
  : folder.startsWith("~/") && home ? `${home}${folder.slice(1)}` : folder;

export class ProjectList {
  constructor() {
    this.lookups = new Lookups();
  }

  // The main area shows the project's board; change-board follows the shared target.
  open(p, cx) {
    const root = this.lookups.projectRoot(p, cx);
    const folder = root || expandHome(p.folder, this.lookups.home(p.machine, cx));
    setShared(PROJECT_BOARD, { on: p.machine ?? null, folder, project: p.id });
    if (findNode(layout(), "view")) run("layout.select", { stack: "view", child: "board-view" });
  }

  link(url) {
    exec(window()?.platform === "macos" ? "open" : "xdg-open", [url]).catch(() => {});
  }

  row(p, t, narrow, count, shown, cx) {
    const github = narrow ? null : this.lookups.github(p, cx);
    const sessions = `${count} ${count === 1 ? "session" : "sessions"}`;
    const base = h_flex().id(`project-${p.id}`).flex_none().items_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected))
      .when(!shown, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.open(p, cx))
      .on_mouse_down("right", () => openOverlay({ mod: "wb-side", kind: "popup", width: 180, height: 84,
        props: { menu: "project", project: p.id } }));
    if (narrow) return h_flex().flex_none().justify_center()
      .child(base.w(32).h(26).justify_center().tooltip(`${p.name} · ${sessions}`).child(projectMark(t, p, 18)));
    return base.h(30).px(8).gap(9)
      .child(projectMark(t, p, 18))
      .child(div().flex_1().min_w(0).truncate().text_color(shown ? t.foreground : t.muted).child(p.name))
      .when(Boolean(github), (el) => el.child(div().id(`project-github-${p.id}`).flex_none().p(3).rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(github)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.link(github); })
        .child(svg("mods/wb-side/github.svg").size(13))))
      .when(Boolean(p.machine), (el) => el.child(hostLabel(t, p.machine)))
      .child(div().flex_none().min_w(14).text_right().text_size(11.5).text_color(count ? t.foreground : t.dim)
        .tooltip(sessions).child(String(count)));
  }

  rows(t, narrow, cx) {
    const list = projects();
    const counts = this.lookups.sessionCounts(list, cx);
    const board = findNode(layout(), "view")?.active === "board-view" ? shared(PROJECT_BOARD)?.project : null;
    if (!list.length) return narrow ? [] : [div().px(8).py(4).text_size(12).line_height("18px").text_color(t.dim)
      .child("Add a repository with + to see its sessions and open its board.")];
    return list.map((p) => this.row(p, t, narrow, counts.get(p.id) ?? 0, p.id === board, cx));
  }
}

// The dialog: machine, folder, name and colour of a new or an existing project.
export class ProjectDialog {
  constructor(options, cx) {
    this.id = options.project ?? null;
    const p = projects().find((x) => x.id === this.id) ?? null;
    this.machine = p?.machine ?? null;
    this.color = p?.color ?? SWATCHES[(projects().length * 5) % SWATCHES.length];
    this.machines = [];
    this.folder = InputState.new({ value: p?.folder ?? "", placeholder: "~ (home)" });
    this.name = InputState.new({ value: p?.name ?? "", placeholder: "Folder name" });
    for (const field of [this.folder, this.name]) {
      field.on("change", (_e, cx) => cx.notify());
      field.on("submit", () => this.save());
    }
    if (checking()) return;
    this.folder.focus();
    cx.spawn(async (cx) => {
      try { this.machines = (await coreMachines()) ?? []; } catch {}
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  save() {
    const id = this.id ?? `p${Date.now().toString(36)}`;
    const project = projectFrom({ id, name: this.name.value(), machine: this.machine, folder: this.folder.value(), color: this.color });
    const list = projects();
    const at = list.findIndex((p) => p.id === id);
    setShared(PROJECTS, at < 0 ? [...list, project] : list.map((p) => p.id === id ? project : p));
    this.close();
  }

  button(t, id, text, action, primary = false) {
    return h_flex().id(id).h(28).px(12).items_center().rounded(8).cursor_pointer().text_size(12).font_medium()
      .border_1().border_color(primary ? t.accent : t.border).bg(primary ? t.accent : t.surface)
      .text_color(primary ? t.accent_foreground : t.foreground).hover((s) => s.opacity(0.85))
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(text);
  }

  render(t) {
    const label = (text) => div().text_size(12).font_medium().text_color(t.muted).child(text);
    const field = (state) => Input.new(state).w_full().h(30).px(9).rounded(8).border_1().border_color(t.border)
      .bg(t.background).text_size(12.5).text_color(t.foreground);
    const hosts = [null, ...this.machines.map((m) => m.name)];
    if (this.machine && !hosts.includes(this.machine)) hosts.push(this.machine);
    const fallback = basename(this.folder.value()) || "home";
    return v_flex().id("project-dialog").w_full().bg(t.popover).text_color(t.foreground).text_size(12.5)
      .child(h_flex().h(44).px(16).items_center().border_b(1).border_color(t.border).font_semibold()
        .child(this.id ? "Edit project" : "New project"))
      .child(v_flex().p(16).gap(14)
        .child(v_flex().gap(6).child(label("Host"))
          .child(h_flex().flex_wrap().gap(6).children(hosts.map((m) => {
            const on = m === this.machine;
            return h_flex().id(`project-host-${m ?? "local"}`).h(26).px(10).gap(6).items_center().rounded(7).cursor_pointer()
              .border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.surface)
              .text_color(on ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => { this.machine = m; cx.notify(); })
              .child(svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(12).flex_none())
              .child(m ?? "This computer");
          }))))
        .child(v_flex().gap(6).child(label("Folder")).child(field(this.folder)))
        .child(v_flex().gap(6).child(label("Name")).child(field(this.name))
          .when(!this.name.value().trim(), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(`Empty: ${fallback}`))))
        .child(v_flex().gap(6).child(label("Colour"))
          .child(h_flex().flex_wrap().gap(4).children(SWATCHES.map((key) =>
            h_flex().id(`project-color-${key}`).size(26).items_center().justify_center().rounded(6).cursor_pointer()
              .when(key === this.color, (el) => el.bg(t.selected))
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => { this.color = key; cx.notify(); })
              .child(div().size(16).rounded(4).bg(t[key])
                .when(key === this.color, (el) => el.border_2().border_color(t.foreground))))))))
      .child(h_flex().px(16).py(12).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1())
        .child(this.button(t, "project-cancel", "Cancel", () => this.close()))
        .child(this.button(t, "project-save", this.id ? "Save" : "Add", () => this.save(), true)));
  }
}
