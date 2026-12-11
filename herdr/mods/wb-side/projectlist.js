// The registered projects under the sessions, and the dialog that adds or edits one. A project
// row shows its mark, name, machine, GitHub link and how many sessions work in it; a bar in its
// colour at its left edge marks the projects the active session works in. A click shows the
// project's board in the main area, a drag onto another row moves the project there, a
// right-click opens its menu (start a session, edit, remove).
// Projects live in shared `wb.projects` (kept by projectstore.js) as
// `{ id, name, machine, folder, color, icon, order, stale }`; the colour is a theme key, so it
// follows the theme; the icon is the name of one of herdr's shipped program icons, or null for
// the letter mark. A stale project's machine could not be read; its row shows dimmed.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Popup } from "gpui-base";
import { checking, closeOverlay, exec, layout, notify, openOverlay, props, run, setShared, shared, spaces, terminals, window } from "herdr";
import { Lookups, projects, shippedIcons } from "./lookups.js";
import { changeProjects, followProjects } from "./projectstore.js";
import {
  ADOPT_SCRIPT, FOLDERS_SCRIPT, adoptedFolder, completeFolder, defaultName, filterIcons, matchFolders, projectFrom,
  sessionBookmark, splitPath,
} from "./projects.js";
import { DEFAULT_COLOR, PROJECT_BOARD, coreMachines, hostLabel, projectMark } from "./spaces.js";
import { findNode } from "./sidebar.js";

/** The swatches the dialog offers: the theme's ansi colours without black, white and greys. */
export const SWATCHES = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14].map((n) => `ansi${n}`);

// The folder completion asks the machine once typing pauses this long, and lists at most MOST.
const DEBOUNCE_MS = 150;
const MOST = 8;

/** Opens the project dialog: a new project, or the one with id `project`. */
export function openProjectDialog(project = null) {
  openOverlay({ mod: "wb-side", kind: "dialog", width: 400, props: { dialog: "project", project } });
}

/** Removes a project. */
export function removeProject(id) {
  changeProjects({ remove: id });
  if (shared(PROJECT_BOARD)?.project === id) setShared(PROJECT_BOARD, null);
}

/** Starts a session in a project: a muster workspace for its repository on a placeholder
 *  bookmark (sessionBookmark), on the project's machine, then a space there running claude,
 *  shown with its tabs. A failure shows as an error notification. The call outlives the menu
 *  that makes it, so it uses no view context. */
export function startSession(id) {
  const p = projects().find((x) => x.id === id);
  if (!p) return;
  const bookmark = sessionBookmark(Date.now());
  exec("sh", ["-c", ADOPT_SCRIPT, "sh", p.folder ?? "", bookmark], { on: p.machine ?? null })
    .then((r) => {
      const folder = r.code === 0 ? adoptedFolder(r.stdout, bookmark) : null;
      if (!folder) throw new Error((r.stderr || r.stdout || "").trim() || `muster adopt exited with ${r.code}`);
      run("space.new", { name: bookmark, folder, machine: p.machine ?? "", argv: ["claude"], focus: true });
      if (shared(PROJECT_BOARD)) setShared(PROJECT_BOARD, null);
      if (findNode(layout(), "view")) run("layout.select", { stack: "view", child: "tabs-view" });
    })
    .catch((e) => notify({ title: `Couldn't start a session in ${p.name}`, body: String(e?.message ?? e), level: "error" }));
}

const expandHome =(folder, home) => !folder || folder === "~" ? home || null
  : folder.startsWith("~/") && home ? `${home}${folder.slice(1)}` : folder;

export class ProjectList {
  // `follow`: this copy keeps the window's project list in step with its home (projectstore.js).
  constructor(cx, follow) {
    this.lookups = new Lookups();
    this.pressed = null; // the project a left press started on, the one a drag moves
    this.over = null; // the project the drag is over
    if (follow) followProjects(cx);
  }

  cancelDrag(cx) {
    if (this.pressed === null) return;
    this.pressed = this.over = null;
    cx.notify();
  }

  // A press and release on the same row opens its board; on another row the pressed project
  // moves to that row's place in the list.
  drop(p, cx) {
    const from = this.pressed, over = this.over;
    this.pressed = this.over = null;
    if (from !== null && over === p.id && from !== p.id) changeProjects({ move: from, to: p.id });
    else if (from === p.id) this.open(p, cx);
    cx.notify();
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

  // `shown`: the main area shows this project's board (selected background). `current`: the
  // active session works in it (a bar in its colour at the left edge, full text colour).
  row(p, t, narrow, count, shown, current, i, fromIndex, cx) {
    const github = narrow ? null : this.lookups.github(p, cx);
    const sessions = `${count} ${count === 1 ? "session" : "sessions"}`;
    const bar = div().absolute().left(0).top(6).bottom(6).w(3).rounded(2).bg(t[p.color] ?? t[DEFAULT_COLOR]);
    const base = h_flex().id(`project-${p.id}`).relative().flex_none().items_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected))
      .when(!shown, (el) => el.hover((s) => s.bg(t.hover)))
      .when(current, (el) => el.child(bar))
      .when(this.pressed === p.id && this.over !== p.id, (el) => el.opacity(0.5))
      .when(Boolean(p.stale) && this.pressed !== p.id, (el) => el.opacity(0.45))
      .when(this.pressed !== null && this.over === p.id && this.pressed !== p.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, (line) => line.bottom(0))
          .when(fromIndex > i, (line) => line.top(0))))
      .on_mouse_down("left", () => { this.pressed = this.over = p.id; })
      .on_mouse_move((_e, cx) => {
        if (this.pressed === null || this.over === p.id) return;
        this.over = p.id;
        cx.notify();
      })
      .on_mouse_up("left", (_e, cx) => this.drop(p, cx))
      .on_mouse_down("right", () => openOverlay({ mod: "wb-side", kind: "popup", width: 180, height: 124,
        props: { menu: "project", project: p.id } }));
    if (narrow) return h_flex().flex_none().justify_center()
      .child(base.w(32).h(26).justify_center()
        .tooltip(`${p.name} · ${sessions}${current ? " · in this session" : ""}${p.stale ? ` · ${p.machine} unreachable` : ""}`).child(projectMark(t, p, 20)));
    return base.h(30).px(8).gap(9)
      .child(projectMark(t, p, 20))
      .child(div().flex_1().min_w(0).truncate().text_color(shown || current ? t.foreground : t.muted).child(p.name))
      .when(Boolean(p.machine), (el) => el.child(hostLabel(t, p.machine)))
      .when(Boolean(github), (el) => el.child(div().id(`project-github-${p.id}`).flex_none().p(3).rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(github)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.link(github); })
        .child(svg("mods/wb-side/github.svg").size(13))))
      .child(div().flex_none().min_w(14).text_right().text_size(11.5).text_color(count ? t.foreground : t.dim)
        .tooltip(sessions).child(String(count)));
  }

  rows(t, narrow, cx) {
    const list = projects();
    const counts = this.lookups.sessionCounts(list, cx);
    const board = findNode(layout(), "view")?.active === "board-view" ? shared(PROJECT_BOARD)?.project : null;
    const active = spaces().find((s) => s.active);
    const current = new Set(active ? this.lookups.sessionProjects(active, list, terminals(), cx).map((p) => p.id) : []);
    if (!list.length) return narrow ? [] : [div().px(8).py(4).text_size(12).line_height("18px").text_color(t.dim)
      .child("Add a repository with + to see its sessions and open its board.")];
    const fromIndex = this.pressed === null ? -1 : list.findIndex((p) => p.id === this.pressed);
    return list.map((p, i) => this.row(p, t, narrow, counts.get(p.id) ?? 0, p.id === board, current.has(p.id), i, fromIndex, cx));
  }
}

// The dialog: machine, folder, name, colour and icon of a new or an existing project. The Folder
// field completes subfolders on the chosen machine; the Name field's placeholder is the name a
// blank one becomes.
export class ProjectDialog {
  constructor(options, cx) {
    this.id = options.project ?? null;
    const p = projects().find((x) => x.id === this.id) ?? null;
    this.machine = p?.machine ?? null;
    this.color = p?.color ?? SWATCHES[(projects().length * 5) % SWATCHES.length];
    this.icon = p?.icon ?? null;
    this.machines = [];
    this.completions = []; // subfolder names completing the folder's last segment
    this.parent = ""; // the typed folder up to its last "/", which the completions sit in
    this.at = 0; // the highlighted completion
    this.ask = 0; // bumped by each change; a listing answering for an older one is dropped
    this.folder = InputState.new({ value: p?.folder ?? "", placeholder: "~ (home)" });
    this.folder.on("change", (_e, cx) => this.folderChanged(cx));
    this.folder.on("submit", (_e, cx) => this.completions.length ? this.accept(this.at, cx) : this.save());
    this.name = this.nameState(p?.name ?? "");
    this.iconSearch = InputState.new({ placeholder: "Search icons" });
    this.iconSearch.on("change", (_e, cx) => cx.notify());
    this.iconSearch.on("submit", () => this.save());
    if (checking()) return;
    this.folder.focus();
    cx.spawn(async (cx) => {
      try { this.machines = (await coreMachines()) ?? []; } catch {}
      cx.notify();
    });
  }

  // InputState takes its placeholder only when made, so a new default name means a new state.
  nameState(value) {
    this.nameDefault = defaultName(this.folder.value());
    const state = InputState.new({ value, placeholder: this.nameDefault });
    state.on("change", (_e, cx) => cx.notify());
    state.on("submit", () => this.save());
    return state;
  }

  folderChanged(cx) {
    if (!this.name.value() && defaultName(this.folder.value()) !== this.nameDefault) {
      const old = this.name;
      this.name = this.nameState("");
      old.release();
    }
    this.complete(cx);
    cx.notify();
  }

  // Lists the subfolders completing the typed folder once typing pauses, on the chosen machine.
  complete(cx) {
    const ask = ++this.ask;
    const split = splitPath(this.folder.value());
    if (!split || checking()) { this.completions = []; return; }
    const on = this.machine ?? null;
    cx.spawn(async (cx) => {
      await cx.sleep(DEBOUNCE_MS);
      if (ask !== this.ask) return;
      let names = [];
      try {
        const r = await exec("sh", ["-c", FOLDERS_SCRIPT, "sh", split.parent, split.segment], { on });
        names = matchFolders(r.stdout, split.segment, MOST);
      } catch {}
      if (ask !== this.ask) return;
      this.parent = split.parent;
      this.completions = names;
      this.at = 0;
      cx.notify();
    });
  }

  closeCompletions() {
    this.ask++;
    this.completions = [];
  }

  // Takes a completion into the field with a "/", so the next level completes.
  accept(i, cx) {
    const name = this.completions[i];
    if (name === undefined) return;
    const next = completeFolder(this.parent, name);
    this.closeCompletions();
    this.folder.set_value(next);
    this.folder.set_selected_range({ start: next.length, end: next.length });
    this.folder.focus();
    this.folderChanged(cx);
  }

  close() {
    closeOverlay(props().overlay);
  }

  save() {
    const id = this.id ?? `p${Date.now().toString(36)}`;
    const project = projectFrom({ id, name: this.name.value(), machine: this.machine, folder: this.folder.value(), color: this.color, icon: this.icon });
    changeProjects({ put: project });
    this.close();
  }

  button(t, id, text, action, primary = false) {
    return h_flex().id(id).h(28).px(12).items_center().rounded(8).cursor_pointer().text_size(12).font_medium()
      .border_1().border_color(primary ? t.accent : t.border).bg(primary ? t.accent : t.surface)
      .text_color(primary ? t.accent_foreground : t.foreground).hover((s) => s.opacity(0.85))
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(text);
  }

  // The Folder field and, while there are completions, the list under it: Up/Down move, Tab or
  // Enter accept, Esc closes, a click accepts.
  folderField(t, field) {
    const list = v_flex().w(368).p(4).gap(1).rounded(8).border_1().border_color(t.border).bg(t.popover).shadow_md()
      .children(this.completions.map((name, i) => h_flex().id(`project-folder-${i}`).h(26).px(8).items_center().rounded(6)
        .cursor_pointer().text_size(12.5)
        .text_color(i === this.at ? t.foreground : t.muted)
        .when(i === this.at, (el) => el.bg(t.selected))
        .when(i !== this.at, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { cx.stop_propagation(); this.accept(i, cx); })
        .child(div().flex_1().min_w(0).truncate().child(`${this.parent}${name}/`))));
    return v_flex()
      .on_key_down((e, cx) => {
        const n = this.completions.length;
        if (!n) return;
        if (e.key === "down") this.at = (this.at + 1) % n;
        else if (e.key === "up") this.at = (this.at - 1 + n) % n;
        else if (e.key === "tab") this.accept(this.at, cx);
        else if (e.key === "escape") this.closeCompletions();
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(Popup.new("project-folder-completions", field(this.folder)).anchor("top_left")
        .when(this.completions.length > 0, (el) => el.content(list)));
  }

  // A search field over herdr's shipped icons, and a grid of the matching ones after "none"
  // (the letter). Each is drawn as the mark it makes in the chosen colour.
  iconPicker(t, field, cx) {
    const names = filterIcons(shippedIcons(cx), this.iconSearch.value());
    const cell = (id, chosen, tip, child, pick) => h_flex().id(id).size(30).flex_none().items_center().justify_center()
      .rounded(6).cursor_pointer().tooltip(tip).border_1()
      .border_color(chosen ? t.accent : t.popover).when(chosen, (el) => el.bg(t.selected))
      .when(!chosen, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.icon = pick; cx.notify(); })
      .child(child);
    const none = cell("project-icon-none", !this.icon, "None: the name's first letter",
      projectMark(t, { name: this.name.value().trim() || this.nameDefault, color: this.color }, 20), null);
    return v_flex().gap(6)
      .child(field(this.iconSearch))
      .child(v_flex().id("project-icons").h(136).overflow_y_scrollbar()
        .child(h_flex().flex_wrap().gap(3).child(none).children(names.map((name) =>
          cell(`project-icon-${name}`, name === this.icon, name, projectMark(t, { icon: name, color: this.color }, 20), name)))));
  }

  render(t, cx) {
    const label = (text) => div().text_size(12).font_medium().text_color(t.muted).child(text);
    const field = (state) => Input.new(state).w_full().h(30).px(9).rounded(8).border_1().border_color(t.border)
      .bg(t.background).text_size(12.5).text_color(t.foreground);
    const hosts = [null, ...this.machines.map((m) => m.name)];
    if (this.machine && !hosts.includes(this.machine)) hosts.push(this.machine);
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
              .on_click((_e, cx) => { this.machine = m; this.closeCompletions(); cx.notify(); })
              .child(svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(12).flex_none())
              .child(m ?? "This computer");
          }))))
        .child(v_flex().gap(6).child(label("Folder")).child(this.folderField(t, field)))
        .child(v_flex().gap(6).child(label("Name")).child(field(this.name)))
        .child(v_flex().gap(6).child(label("Colour"))
          .child(h_flex().flex_wrap().gap(4).children(SWATCHES.map((key) =>
            h_flex().id(`project-color-${key}`).size(26).items_center().justify_center().rounded(6).cursor_pointer()
              .when(key === this.color, (el) => el.bg(t.selected))
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => { this.color = key; cx.notify(); })
              .child(div().size(16).rounded(4).bg(t[key])
                .when(key === this.color, (el) => el.border_2().border_color(t.foreground)))))))
        .child(v_flex().gap(6).child(label("Icon")).child(this.iconPicker(t, field, cx))))
      .child(h_flex().px(16).py(12).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1())
        .child(this.button(t, "project-cancel", "Cancel", () => this.close()))
        .child(this.button(t, "project-save", this.id ? "Save" : "Add", () => this.save(), true)));
  }
}
