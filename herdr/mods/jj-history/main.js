// The right panel's Version control: the jj history of the repository the project view picker
// shows for the shown space (repo-view.js), read in the session's checkout there on its machine,
// so `@` is the session's working copy. Before wb-side published the session's repositories, it
// follows the focused agent: the folder its `herdr.folder` label names, on its space's machine.
// `bare: true` drops the surface background, as herdr's panels do inside the right panel.
// Three views: the agent's work (vcs.AGENT_REVSET), the revset `jj log` uses without
// arguments, and the operation log. A click on a commit opens diff-view with that
// commit's changes against its first parent.
//
// Every read goes through vcs.js with `--ignore-working-copy`, so the panel never
// snapshots or changes a repository. It reads only while a jj-history block is on screen:
// a local repository again whenever its operation heads change, a remote one every
// REMOTE_POLL ms.
import { View, div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, spaces, focused, layout, readTextFile, watchFolder, openOverlay,
  theme, settings, checking, panes, props, shared, window as appWindow } from "herdr";
import { REPO_VIEW, SESSION_REPOS, shownRepoOf } from "./repo-view.js";
import { graph, opLog, AGENT_REVSET, LIMIT } from "./vcs.js";
import { layout as lanes } from "./lanes.js";
import { commitRow, diffProps, segments, storeDir, onScreen, holds, laneColor } from "./rows.js";

const MOD = "jj-history";
const ROW = 40, LANE = 14;
const REMOTE_POLL = 10000;
// A local repository also reads at this interval, in case its watch misses a change.
const LOCAL_POLL = 60000;
const MODES = [["work", "Agent's work"], ["log", "jj log"], ["ops", "Operations"]];

// The project view's repository, else the agent the cockpit serves: the one an agent block
// shows, else the focused one.
function focusTarget() {
  const f = focused();
  const space = spaces().find((s) => s.active);
  const repo = shownRepoOf({ space, published: shared(SESSION_REPOS), picks: shared(REPO_VIEW), focused: f, terminals: terminals(), panes: panes() });
  if (repo) return { key: `repo\n${repo.machine ?? ""}\n${repo.folder}`, agent: null, root: repo.folder, on: repo.machine };
  const all = agents();
  const a = all.find((x) => x.address === f?.agent) ?? all.find((x) => x.focused);
  if (!a) return null;
  const root = terminals().find((t) => t.address === a.address)?.labels?.["herdr.folder"] ?? null;
  const on = spaces().find((s) => s.id === a.space)?.machine ?? null;
  return { key: `${a.address}\n${on ?? ""}\n${root ?? ""}`, agent: a, root, on };
}

// Whether to read now: the window is up and a jj-history block is on its shown path. A
// copy outside the layout (an overlay, a pane) counts as shown.
function shown() {
  if (appWindow()?.visible === false) return false;
  const root = layout();
  return holds(root, MOD) ? onScreen(root, MOD) : true;
}

export default class History extends View {
  init(given, cx) {
    // A block can start with empty init props; props() holds the layout's.
    const p = given && Object.keys(given).length ? given : props();
    this.bare = p?.bare === true;
    this.mode = "work";
    this.target = null;
    this.data = null;
    this.error = null;
    this.loading = false;
    this.again = false;
    this.dirty = false;
    this.readAt = 0;
    this.watching = null;
    this.visible = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        this.tick(cx);
        await cx.sleep(1000);
      }
    });
  }

  close() { this.stopWatch(); }

  // Runs every second and reads nothing by itself: it notices a new focused agent, the
  // block coming on screen and a due poll, and starts a read then.
  tick(cx) {
    if (!shown()) {
      if (this.visible) { this.visible = false; this.stopWatch(); }
      return;
    }
    const t = focusTarget();
    if (t && t.key !== this.target?.key) {
      this.target = t;
      this.data = null;
      this.error = null;
      this.stopWatch();
      this.dirty = true;
      cx.notify();
    }
    if (!this.target?.root) return;
    if (!this.visible) { this.visible = true; this.dirty = true; }
    if (!this.watching && this.target.on === null) this.startWatch(cx);
    const poll = this.target.on === null ? LOCAL_POLL : REMOTE_POLL;
    if (this.dirty || Date.now() - this.readAt > poll) this.refresh(cx);
  }

  // Watches the store's operation heads, which change with every jj operation in any
  // workspace of the repository. watchFolder covers this machine only.
  startWatch(cx) {
    const repo = this.target;
    const watching = { repo, pending: null };
    this.watching = watching;
    cx.spawn(async () => {
      try {
        const file = await readTextFile(`${repo.root}/.jj/repo`).catch(() => null);
        const dir = `${storeDir(repo.root, file)}/op_heads`;
        while (this.watching === watching) {
          watching.pending = watchFolder(dir);
          const paths = await watching.pending;
          if (this.watching === watching && paths.length) this.dirty = true;
        }
      } catch { /* no watch: LOCAL_POLL still reads */ }
    });
  }

  stopWatch() {
    this.watching?.pending?.cancel();
    this.watching = null;
  }

  refresh(cx) {
    this.dirty = false;
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    const target = this.target, mode = this.mode;
    const repo = { root: target.root, on: target.on };
    cx.spawn(async (cx) => {
      let data = null, error = null;
      try {
        if (mode === "ops") data = { mode, ...(await opLog(repo)) };
        else {
          const g = await graph(repo, { revset: mode === "work" ? AGENT_REVSET : null });
          data = { mode, ...g, lanes: lanes(g.rows) };
        }
      } catch (e) { error = String(e?.message ?? e); }
      this.loading = false;
      if (this.target === target && this.mode === mode) {
        this.data = data;
        this.error = error;
        this.readAt = Date.now();
      }
      if (this.again || this.mode !== mode || this.target !== target) { this.again = false; this.dirty = true; }
      cx.notify();
    });
  }

  setMode(mode, cx) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.data = null;
    this.error = null;
    if (this.target?.root) this.refresh(cx);
    cx.notify();
  }

  render() {
    const t = theme();
    return v_flex().id("root").size_full().when(!this.bare, (el) => el.bg(t.surface)).p(8).gap(8).text_size(13).text_color(t.foreground)
      .child(this.header(t))
      .child(v_flex().id("rows-card").flex_1().min_h(0).rounded(10).border(1).border_color(t.border).bg(t.background)
        .overflow_hidden().child(this.body(t)));
  }

  header(t) {
    const segment = ([mode, label]) => div().id(`mode-${mode}`).flex_1().h(26).flex().items_center().justify_center()
      .rounded(7).text_size(12).cursor_pointer()
      .text_color(mode === this.mode ? t.foreground : t.muted)
      .when(mode === this.mode, (el) => el.bg(t.selected))
      .hover((s) => s.bg(mode === this.mode ? t.selected : t.hover))
      .on_click((_e, cx) => this.setMode(mode, cx))
      .child(label);
    const where = this.target?.root
      ? `${this.target.root.split("/").slice(-2).join("/")}${this.target.on ? ` on ${this.target.on}` : ""}`
      : "";
    return v_flex().gap(6)
      .child(h_flex().id("modes").p(2).gap(2).rounded(9).border(1).border_color(t.border).bg(t.background)
        .children(MODES.map(segment)))
      .when(Boolean(where), (el) => el.child(div().px(4).text_size(11).text_color(t.muted).truncate().child(where)));
  }

  note(t, text) {
    return div().p(12).text_size(12).text_color(t.muted).child(text);
  }

  body(t) {
    if (!this.target) return this.note(t, "No agent in focus.");
    if (!this.target.root) return this.note(t, "This agent's terminal names no repository folder.");
    if (this.error) return this.note(t, this.error);
    const data = this.data;
    if (!data) return this.note(t, "Reading the history…");
    const items = data.mode === "ops"
      ? data.ops.map((op) => this.opRow(t, op))
      : data.rows.map((row, i) => this.commitRow(t, row, data.lanes.rows[i], data.lanes.width));
    if (!items.length) items.push(this.note(t, data.mode === "ops" ? "No operations." : "No commits in this revset."));
    if (data.capped) items.push(this.note(t, `Shows the first ${LIMIT}; there are more.`));
    return v_flex().id("rows").size_full().overflow_y_scrollbar().py(4).children(items);
  }

  commitRow(t, raw, lane, width) {
    const r = commitRow(raw);
    const mono = settings().font_family;
    const props = diffProps(raw, this.target);
    const tag = (tg, i) => div().id(`tag-${r.key}-${i}`).flex_none().h(16).px(5).rounded(8).border(1).flex().items_center()
      .text_size(10.5)
      .border_color(tg.kind === "workspace" ? t.accent : t.border)
      .text_color(tg.kind === "workspace" ? t.accent : tg.kind === "bookmark" ? t.ansi5 : t.muted)
      .child(tg.text);
    return h_flex().id(`commit-${r.key}`).h(ROW).flex_none().pr(10).gap(6).items_center()
      .when(Boolean(props), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => openOverlay({ mod: "diff-view", props, kind: "dialog", width: 960, height: 720 })))
      .child(this.graphCell(t, r, lane, width))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(5).items_center().min_w(0)
          .child(h_flex().flex_none().font_family(mono).text_size(12)
            .child(div().text_color(t.accent).font_semibold().child(r.prefix))
            .child(div().text_color(t.muted).child(r.rest)))
          .children(r.tags.map(tag))
          .child(div().flex_1())
          .child(div().flex_none().text_size(11).text_color(t.muted).child(r.time)))
        .child(div().truncate().text_size(12.5)
          .text_color(r.desc ? t.foreground : t.muted)
          .child(r.desc ?? "(no description)")));
  }

  // The commit's lane, its lines to the rows above and below, and its node.
  graphCell(t, r, lane, width) {
    const lines = segments(lane.lines, LANE, ROW).map(([x1, y1, x2, y2, c]) => {
      const mid = (y1 + y2) / 2;
      const path = x1 === x2
        ? PathBuilder.stroke(1.5).move_to(x1, y1).line_to(x2, y2).build()
        : PathBuilder.stroke(1.5).move_to(x1, y1).cubic_bezier_to(x2, y2, x1, mid, x2, mid).build();
      return globalThis.window.paint_path(path, t[laneColor(c)]).absolute().top(0).left(0).size_full();
    });
    const x = lane.lane * LANE + LANE / 2;
    const size = r.current ? 10 : 8;
    const node = div().absolute().left(x - size / 2).top(ROW / 2 - size / 2).size(size).rounded(size / 2)
      .when(r.current, (el) => el.border(2).border_color(t.accent).bg(t.background))
      .when(!r.current, (el) => el.bg(t[laneColor(lane.color)]));
    return div().relative().flex_none().w(Math.max(width, 1) * LANE + 6).h(ROW).children([...lines, node]);
  }

  opRow(t, op) {
    const mono = settings().font_family;
    return v_flex().id(`op-${op.id}`).h(ROW).flex_none().px(10).gap(2).justify_center()
      .child(div().truncate().text_size(12.5).child(op.desc))
      .child(h_flex().gap(8).text_size(11).text_color(t.muted)
        .child(div().font_family(mono).child(op.id))
        .child(div().child(op.time)));
  }
}
