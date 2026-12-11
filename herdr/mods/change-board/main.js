// The change board of the shown space: its repository's OpenSpec changes as cards in the
// columns idea, proposed, in progress and archived, with the agents working on each.
// The data comes from the OpenSpec CLI on the space's machine (board.js); a local
// repository refreshes when anything under `openspec/` changes, a remote one polls.
// A click on an agent shows it in the cockpit.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, exec, home, panes, run, setShared, shared, spaces, terminals, theme, watchFolder, window } from "herdr";
import { COLUMNS, board, command, labelledAgents, parse, spaceFolder } from "./board.js";

// A remote space polls this often while the window is visible.
const POLL_MS = 20000;
// The stack that holds the cockpit and the board, and the shared per-space choice of view.
const STACK = "center";
const OVERRIDE = "board.override";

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

  /** The machine and folder the board serves: the shown space's. */
  current() {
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
    run("layout.select", { stack: STACK, child: "cockpit" });
    // The switch returns this space to the board.
    const override = shared(OVERRIDE) ?? {};
    if (override[agent.space] !== "board") setShared(OVERRIDE, { ...override, [agent.space]: "board" });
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

    return v_flex().id("change-board").size_full().bg(t.canvas).p(12).gap(10).text_size(13).text_color(t.foreground)
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().font_semibold().text_size(14).child("Changes"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(where + root.replace(home(), "~"))))
      .when(status !== null, (el) => el.child(div().text_color(this.error ? t.ansi1 : t.muted).child(status)))
      .child(h_flex().id("columns").flex_1().min_h(0).gap(10).items_start().children(
        COLUMNS.map((c) => this.column(c, cols[c.id], t))));
  }

  column(col, cards, t) {
    return v_flex().id(`col-${col.id}`).flex_1().min_w(0).max_h("100%").gap(8).p(8)
      .rounded(12).border(1).border_color(t.border).bg(t.surface)
      .child(h_flex().px(4).gap(6).items_center()
        .child(div().font_semibold().child(col.title))
        .child(div().text_color(t.muted).child(String(cards.length))))
      .child(v_flex().id(`cards-${col.id}`).gap(8).min_h(0).overflow_y_scrollbar().children(
        cards.map((card) => this.card(card, t))));
  }

  card(card, t) {
    const id = `card-${card.name}`;
    const pct = card.total ? `${Math.round((100 * card.completed) / card.total)}%` : "0%";
    return v_flex().id(id).flex_none().p(10).gap(6).rounded(10).border(1)
      .border_color(card.ready ? t.accent : t.border).bg(t.raised)
      .child(div().font_semibold().truncate().child(card.name))
      .when(card.total > 0, (el) => el
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().h(4).rounded(2).bg(t.border)
            .child(div().h_full().w(pct).rounded(2).bg(card.ready ? t.accent : t.muted)))
          .child(div().flex_none().text_size(12).text_color(t.muted).child(`${card.completed}/${card.total}`))))
      .when(card.ready, (el) => el
        .child(div().text_size(12).text_color(t.accent).child("Ready to archive")))
      .children(card.agents.map((a) => h_flex().id(`${id}-${a.address}`).gap(6).px(6).py(3).items_center()
        .rounded(6).hover((s) => s.bg(t.hover))
        .on_click(() => this.jump(a))
        .child(div().size(8).flex_none().rounded(4).bg(t[a.status] ?? t.idle))
        .child(div().flex_1().min_w(0).truncate().text_size(12)
          .child(`${a.space_name} / ${a.pane_name ?? a.tab_name}`))));
  }
}
