// The change board of a project, else of the shown space: its repository's OpenSpec changes as
// cards in the columns idea, proposed, in progress and archived, side by side, with the agents
// working on each. Each column scrolls on its own. Shared `change-board.project`,
// `{ on, folder, project }`, names the project's machine and folder, and its id in wb-side's
// `wb.projects`, whose mark and name head the board; while it is null the board follows the
// shown space.
// The data comes from the OpenSpec CLI on that machine (board.js); a local
// repository refreshes when anything under `openspec/` changes, a remote one polls.
// A click on an agent focuses it; a click elsewhere on a card selects the change: shared
// `change-board.selected` holds `{ on, root, change, archived }`, which the `change-issue`
// block beside the board shows; a click on the selected card clears it. That block is hidden
// while no change of the shown repository is selected. A selection outside the shown
// repository, or of a change it no longer lists, is cleared once the changes are read.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, exec, home, panes, run, setShared, shared, spaces, terminals, theme, watchFolder, window } from "herdr";
import { COLUMNS, board, command, labelledAgents, parse, spaceFolder } from "./board.js";

const SELECTED = "change-board.selected";
// The layout block that shows the selected change beside the board.
const DETAIL = "board-detail";
const PROJECT = "change-board.project";

// The registered projects (wb-side's shared `wb.projects`): `{ id, name, color, icon }` and more.
const PROJECTS = "wb.projects";

// White or near-black, whichever reads on a hex fill.
const inkOn = (fill) => {
  if (!/^#[0-9a-f]{6}$/i.test(fill ?? "")) return "#ffffff";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16) / 255)
    .map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "#1b1b1b" : "#ffffff";
};

/** A project's mark as wb-side draws it: a rounded square in its colour holding its icon (one of
 *  herdr's shipped `icons/<name>.svg`), else its name's first letter. */
function projectMark(t, p, size) {
  const fill = t[p.color] ?? t.ansi6;
  const mark = div().size(size).flex_none().flex().rounded(5).bg(fill).items_center().justify_center().text_color(inkOn(fill));
  return p.icon ? mark.child(svg(`icons/${p.icon}.svg`).size(Math.round(size * 0.75)))
    : mark.text_size(Math.round(size * 0.58 * 2) / 2).font_bold().child([...(p.name || "?")][0].toUpperCase());
}

// A remote space polls this often while the window is visible.
const POLL_MS = 20000;

export default class ChangeBoard extends View {
  init(_props, cx) {
    this.target = null;
    this.root = null;
    this.changes = [];
    this.error = null;
    this.loading = false;
    this.again = false;
    // The pending watch of a local repository's `openspec/`, and the target it serves.
    this.watch = null;
    this.watching = null;
    // A local folder whose watch was refused polls like a remote one.
    this.watchFailed = false;
    cx.timer.every(POLL_MS, (cx) => {
      if (!this.target || window()?.visible === false) return;
      if (this.target.on !== null || this.watchFailed) this.refresh(cx);
    });
  }

  /** The machine and folder the board serves: the project's, else the shown space's. */
  current() {
    const project = shared(PROJECT);
    if (project && typeof project === "object") {
      const on = project.on ?? null, folder = project.folder || null;
      return { key: `${on ?? ""}\n${folder ?? ""}`, space: null, on, folder };
    }
    const space = spaces().find((s) => s.active);
    if (!space) return null;
    const folder = spaceFolder(space, panes());
    return { key: `${space.machine ?? ""}\n${folder ?? ""}`, space: space.id, on: space.machine, folder };
  }

  // Another space or folder starts over: what was read for the previous one goes at once,
  // so a remote space never shows another machine's changes.
  follow(cx) {
    const next = this.current();
    if ((next?.key ?? null) === (this.target?.key ?? null)) return;
    this.target = next;
    this.root = null;
    this.changes = [];
    this.error = null;
    this.watch?.cancel();
    this.watch = null;
    this.watching = null;
    this.watchFailed = false;
    if (next) this.refresh(cx);
  }

  refresh(cx) {
    if (this.loading) { this.again = true; return; }
    const target = this.target;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec(command.cmd, command.args, { cwd: target.folder ?? undefined, on: target.on });
        if (this.target !== target) return;
        const { root, changes } = parse(r.stdout, r.stderr);
        this.root = root;
        this.changes = changes;
        this.error = null;
        const sel = shared(SELECTED);
        if (sel && ((sel.on ?? null) !== target.on || sel.root !== root || !changes.some((c) => c.name === sel.change))) {
          setShared(SELECTED, null);
        }
        if (root && target.on === null && this.watching !== target && !this.watchFailed) this.watchRoot(root, target, cx);
      } catch (e) {
        if (this.target === target) this.error = String(e?.message ?? e);
      } finally {
        this.loading = false;
        cx.notify();
        if (this.again) { this.again = false; if (this.target) this.refresh(cx); }
      }
    });
  }

  watchRoot(root, target, cx) {
    this.watching = target;
    cx.spawn(async (cx) => {
      try {
        while (this.target === target) {
          this.watch = watchFolder(`${root}/openspec`);
          const paths = await this.watch;
          if (this.target !== target) return;
          if (paths.length) this.refresh(cx);
        }
      } catch {
        // Too many watched folders, or `openspec/` went away: poll instead.
        if (this.target === target) this.watchFailed = true;
      }
    });
  }

  jump(agent) {
    run("agent.focus", { terminal: agent.address });
  }

  render(cx) {
    this.follow(cx);
    const t = theme();
    const cols = board(this.changes, labelledAgents(agents(), terminals()));
    const where = this.target?.on ? `${this.target.on}: ` : "";
    const root = this.root ?? this.target?.folder ?? "";
    const status = !this.target ? "No space shown"
      : this.error ? this.error
      : !this.root && this.loading ? "Reading changes…"
      : !this.root ? "No OpenSpec repository here"
      : null;
    const sel = shared(SELECTED);
    const selected = sel && this.root && sel.root === this.root && (sel.on ?? null) === this.target?.on ? sel.change : null;
    const pid = shared(PROJECT)?.project;
    const projects = shared(PROJECTS);
    const project = pid && Array.isArray(projects) ? projects.find((p) => p?.id === pid) : null;
    this.showDetail(Boolean(selected));

    return v_flex().id("change-board").size_full().min_h(0).overflow_hidden().text_size(13).text_color(t.foreground)
      .child(h_flex().h(32).flex_none().px(14).gap(8).items_center().text_size(12.5)
        .when(Boolean(project), (el) => el.child(projectMark(t, project, 18)))
        .child(div().flex_none().font_medium().child(project?.name || "Board"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_color(t.dim)
          .child(where + root.replace(home(), "~"))))
      .when(status !== null, (el) => el.child(div().px(14).py(6).text_size(12).text_color(this.error ? t.ansi1 : t.dim).child(status)))
      .when(Boolean(this.root), (el) => el.child(h_flex().id("columns").flex_1().min_h(0).px(10).pb(10).gap(10)
        .children(COLUMNS.map((c) => this.column(c, cols[c.id], selected, t)))));
  }

  column(col, cards, selected, t) {
    return v_flex().id(`col-${col.id}`).flex_1().min_w(0).h_full().gap(8).p(8)
      .rounded(12).border(1).border_color(t.border).bg(t.surface)
      .child(h_flex().flex_none().px(4).gap(6).items_center()
        .child(div().font_semibold().child(col.title))
        .child(div().text_color(t.muted).child(String(cards.length))))
      .child(v_flex().id(`cards-${col.id}`).flex_1().min_h(0).gap(8).overflow_y_scrollbar()
        .children(cards.map((card) => this.card(card, card.name === selected, t))));
  }

  // A click on the selected card clears the selection.
  select(card, selected) {
    setShared(SELECTED, selected ? null : { on: this.target.on, root: this.root, change: card.name, archived: card.archived });
  }

  // The `board-detail` block beside the board shows only while a change of the shown
  // repository is selected; without one the board takes the full width.
  showDetail(shown) {
    if (this.detailShown === shown) return;
    this.detailShown = shown;
    run(shown ? "layout.show" : "layout.hide", { id: DETAIL });
  }

  card(card, selected, t) {
    const id = `card-${card.name}`;
    // One segment per task, filled for the done ones. The count sits in a fixed-width slot, so
    // every card's bar is equally wide whatever "x/y" reads.
    const segments = Array.from({ length: card.total }, (_, i) => div().flex_1().h(4).rounded(1)
      .bg(i < card.completed ? (card.ready ? t.accent : t.muted) : t.border));
    return v_flex().id(id).flex_none().w_full().p(10).gap(6).rounded(10).border(1)
      .border_color(card.ready ? t.accent : t.border).bg(selected ? t.selected : t.raised).cursor_pointer()
      .hover((s) => s.border_color(card.ready ? t.accent : t.input))
      .on_click(() => this.select(card, selected))
      .child(div().font_semibold().truncate().child(card.name))
      .when(card.total > 0, (el) => el
        .child(h_flex().gap(8).items_center()
          .child(h_flex().flex_1().gap(2).items_center().children(segments))
          .child(h_flex().w(44).flex_none().justify_end().text_size(12).text_color(t.muted)
            .child(`${card.completed}/${card.total}`))))
      .when(card.ready, (el) => el
        .child(div().text_size(12).text_color(t.accent).child("Ready to archive")))
      .children(card.agents.map((a) => h_flex().id(`${id}-${a.address}`).gap(6).px(6).py(3).items_center()
        .rounded(6).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.jump(a); })
        .child(div().size(8).flex_none().rounded(4).bg(t[a.status] ?? t.idle))
        .child(div().flex_1().min_w(0).truncate().text_size(12)
          .child(`${a.space_name} / ${a.pane_name ?? a.tab_name}`))));
  }
}
