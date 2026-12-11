// The change board of the shown space: its repository's OpenSpec changes as full-width cards
// in the sections idea, proposed, in progress and archived, with the agents working on each.
// A section's header folds it; the folds are kept in shared `change-board.folded`.
// The data comes from the OpenSpec CLI on the space's machine (board.js); a local
// repository refreshes when anything under `openspec/` changes, a remote one polls.
// A click on an agent shows it in the cockpit; a click elsewhere on a card opens the
// change in the `change-issue` dialog. Props: `bare` drops the border, corners and
// background, as in herdr's Files and Changes panels.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, exec, home, openOverlay, panes, props, run, setShared, shared, spaces, terminals, theme, watchFolder, window } from "herdr";
import { SECTIONS, board, command, isFolded, labelledAgents, parse, spaceFolder } from "./board.js";

const FOLDED = "change-board.folded";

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
  }

  render(cx) {
    this.follow(cx);
    const t = theme();
    const bare = props()?.bare === true;
    const cols = board(this.changes, labelledAgents(agents(), terminals()));
    const where = this.target?.on ? `${this.target.on}: ` : "";
    const root = this.root ?? this.target?.folder ?? "";
    const status = !this.target ? "No space shown"
      : this.error ? this.error
      : !this.root && this.loading ? "Reading changes…"
      : !this.root ? "No OpenSpec repository here"
      : null;

    return v_flex().id("change-board").size_full().min_h(0).overflow_hidden().text_size(13).text_color(t.foreground)
      .when(!bare, (el) => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(8).items_center()
        .when(bare, (el) => el.text_size(12.5))
        .when(!bare, (el) => el.border_b(1).border_color(t.border))
        .child((bare ? div().font_medium() : div().font_semibold()).child("Board"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(bare ? 12.5 : 12).text_color(t.dim)
          .child(where + root.replace(home(), "~"))))
      .child(v_flex().id("sections").flex_1().min_h(0).overflow_y_scrollbar().px(8).pb(8).gap(4)
        .when(status !== null, (el) => el.child(div().p(6).text_size(12).text_color(this.error ? t.ansi1 : t.dim).child(status)))
        .when(Boolean(this.root), (el) => el.children(SECTIONS.map((c) => this.section(c, cols[c.id], t)))));
  }

  section(sec, cards, t) {
    const folded = isFolded(shared(FOLDED), sec.id);
    return v_flex().id(`sec-${sec.id}`).flex_none().gap(6)
      .child(h_flex().id(`sec-head-${sec.id}`).h(28).px(6).gap(6).items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(() => setShared(FOLDED, { ...(shared(FOLDED) ?? {}), [sec.id]: !folded }))
        .child(svg(`mods/files/chevron-${folded ? "right" : "down"}.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().font_medium().child(sec.title))
        .child(div().text_color(t.muted).child(String(cards.length))))
      .when(!folded, (el) => el.children(cards.map((card) => this.card(card, t))));
  }

  open(card) {
    openOverlay({
      mod: "change-issue",
      kind: "dialog",
      width: 0.8,
      height: 0.85,
      props: { on: this.target.on, root: this.root, change: card.name, archived: card.archived },
    });
  }

  card(card, t) {
    const id = `card-${card.name}`;
    // One segment per task, filled for the done ones. The count sits in a fixed-width slot, so
    // every card's bar is equally wide whatever "x/y" reads.
    const segments = Array.from({ length: card.total }, (_, i) => div().flex_1().h(4).rounded(1)
      .bg(i < card.completed ? (card.ready ? t.accent : t.muted) : t.border));
    return v_flex().id(id).flex_none().w_full().p(10).gap(6).rounded(10).border(1)
      .border_color(card.ready ? t.accent : t.border).bg(t.raised).cursor_pointer()
      .hover((s) => s.border_color(card.ready ? t.accent : t.input))
      .on_click(() => this.open(card))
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
