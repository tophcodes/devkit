// One OpenSpec change laid out like a GitHub issue, opened by change-board as a dialog.
// Props: `on` (the space's machine, null here), `root` (the repository), `change` (its name,
// the archive folder's name when archived) and `archived`. It reads the change's files on
// that machine once when it opens, and `openspec status --change <change> --json` for an open
// change's schema and artifacts (issue.js parses both).
// The header holds the name, the stage, the task progress and the schema. The main column
// shows the proposal (an idea's idea.md), the tasks as a read-only checklist under their
// headings, then design.md and each spec delta, folded until clicked. The side column lists
// the agents labelled with the change (a click shows one and closes the dialog), the
// artifacts present and the created date. Esc or a click beside it closes the dialog.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { agents, closeOverlay, exec, home, props, readTextFile, run, terminals, theme } from "herdr";
import { agentsOn, artifacts, changeDir, parseMeta, parseTasks, specDeltas, stage } from "./issue.js";

// Each stage's label and theme colour.
const STAGES = {
  idea: { label: "Idea", color: "ansi5" },
  proposed: { label: "Proposed", color: "ansi4" },
  progress: { label: "In progress", color: "working" },
  ready: { label: "Ready to archive", color: "accent" },
  archived: { label: "Archived", color: "muted" },
};

export default class ChangeIssue extends View {
  init(given, cx) {
    // An overlay can start with empty init props; props() holds what openOverlay passed.
    const p = given && Object.keys(given).length ? given : props();
    this.data = null;
    this.error = null;
    // The folded sections the person opened, by key (`design`, `spec:<cap>`).
    this.opened = new Set();
    if (p?.root && p?.change) this.load(p, cx);
  }

  load({ on = null, root, change, archived = false }, cx) {
    const dir = changeDir(root, change, archived);
    cx.spawn(async (cx) => {
      try {
        const found = await exec("find", [".", "-type", "f", "(", "-name", "*.md", "-o", "-name", ".openspec.yaml", ")"], { cwd: dir, on });
        if (found.code !== 0) throw new Error(found.stderr.trim() || `find failed in ${dir}`);
        const files = found.stdout.split("\n").filter(Boolean);
        const read = (rel) => (files.includes(`./${rel}`) ? readTextFile(`${dir}/${rel}`, { on }) : Promise.resolve(null));
        const specs = specDeltas(files);
        const [meta, idea, proposal, design, tasks, deltas, status] = await Promise.all([
          read(".openspec.yaml"),
          read("idea.md"),
          read("proposal.md"),
          read("design.md"),
          read("tasks.md"),
          Promise.all(specs.map(async (s) => ({ ...s, text: await read(s.path) }))),
          archived ? null : this.status(change, root, on),
        ]);
        const m = parseMeta(meta);
        this.data = {
          dir,
          schema: status?.schemaName ?? m.schema,
          created: m.created,
          idea,
          proposal,
          design,
          tasks: parseTasks(tasks),
          deltas,
          artifacts: artifacts(files, status),
        };
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  // The CLI's status of an open change, or null when it fails: the files decide then.
  async status(change, root, on) {
    try {
      const r = await exec("openspec", ["status", "--change", change, "--json"], { cwd: root, on });
      return JSON.parse(r.stdout);
    } catch {
      return null;
    }
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const d = this.data;
    const on = d ? agentsOn(p.change, agents(), terminals()) : [];
    return v_flex().id("change-issue").size_full().bg(t.background).text_color(t.foreground).text_size(13)
      .child(this.header(p, d, on, t))
      .child(!d
        ? div().p(24).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? (p.change ? "Reading the change…" : "No change"))
        : h_flex().flex_1().min_h(0).items_start()
          .child(this.main(d, t))
          .child(this.side(p, d, on, t)));
  }

  header(p, d, on, t) {
    const where = `${p.on ? `${p.on}: ` : ""}${(p.root ?? "").replace(home(), "~")}`;
    const s = d && STAGES[stage({ archived: Boolean(p.archived), schema: d.schema, done: d.tasks.done, total: d.tasks.total, agents: on.length })];
    return v_flex().flex_none().px(24).pt(18).pb(14).gap(8).border_b(1).border_color(t.border)
      .child(h_flex().gap(12).items_start()
        .child(div().flex_1().min_w(0).text_size(22).font_semibold().child(p.change ?? ""))
        .child(div().id("close").flex_none().px(6).rounded(4).cursor_pointer().text_color(t.muted)
          .hover((st) => st.bg(t.hover).text_color(t.foreground))
          .accessibility_label("Close").tooltip("Close")
          .on_click(() => closeOverlay(p.overlay)).child("✕")))
      .when(Boolean(d), (el) => el.child(h_flex().gap(10).items_center().text_color(t.muted)
        .child(div().flex_none().px(10).py(2).rounded_full().border(1).border_color(t[s.color]).text_color(t[s.color])
          .font_medium().text_size(12).child(s.label))
        .when(d.tasks.total > 0, (row) => row.child(div().flex_none().child(`${d.tasks.done} of ${d.tasks.total} tasks`)))
        .when(Boolean(d.schema), (row) => row.child(div().flex_none().text_color(t.dim).child(d.schema)))
        .child(div().flex_1().min_w(0).truncate().text_right().text_color(t.dim).child(where))));
  }

  main(d, t) {
    const body = d.idea ?? d.proposal;
    const bodyName = d.idea ? "idea.md" : "proposal.md";
    return v_flex().id("issue-main").flex_1().min_w(0).h_full().overflow_y_scrollbar().px(24).py(18).gap(20)
      .child(body ? this.box(bodyName, TextView.markdown("body", body).selectable(true), t)
        : div().text_color(t.dim).child("No proposal yet"))
      .when(d.tasks.total > 0, (el) => el.child(this.tasks(d.tasks, t)))
      .when(Boolean(d.design), (el) => el.child(this.fold("design", "design.md", d.design, t)))
      .children(d.deltas.filter((s) => s.text).map((s) => this.fold(`spec:${s.cap}`, `specs/${s.cap}`, s.text, t)));
  }

  // A bordered card with a file name strip on top, like a comment on an issue.
  box(name, content, t) {
    return v_flex().flex_none().w_full().rounded(8).border(1).border_color(t.border).overflow_hidden()
      .child(div().px(14).py(7).bg(t.surface).border_b(1).border_color(t.border).text_size(12).text_color(t.muted).child(name))
      .child(div().px(16).py(12).child(content));
  }

  tasks(tasks, t) {
    return v_flex().flex_none().gap(10)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().text_size(15).child("Tasks"))
        .child(div().text_color(t.muted).child(`${tasks.done} of ${tasks.total}`)))
      .children(tasks.groups.map((g, gi) => v_flex().id(`group-${gi}`).flex_none().gap(4)
        .when(g.title !== null, (el) => el.child(div().font_medium().pt(4).child(g.title)))
        .children(g.items.map((item) => h_flex().gap(8).items_start()
          .child(div().mt(2).size(14).flex_none().flex().items_center().justify_center().rounded(3).border(1)
            .border_color(item.done ? t.muted : t.input).when(item.done, (box) => box.bg(t.muted).text_color(t.background)
              .child(svg("mods/change-issue/check.svg").size(10))))
          .child(div().flex_1().min_w(0).text_color(item.done ? t.muted : t.foreground).child(item.text))))));
  }

  fold(key, title, text, t) {
    const open = this.opened.has(key);
    return v_flex().flex_none().w_full().rounded(8).border(1).border_color(t.border).overflow_hidden()
      .child(h_flex().id(`fold-${key}`).px(12).py(7).gap(8).items_center().bg(t.surface).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { if (open) this.opened.delete(key); else this.opened.add(key); cx.notify(); })
        .child(svg(`mods/files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().font_medium().child(title)))
      .when(open, (el) => el.child(div().px(16).py(12).border_t(1).border_color(t.border)
        .child(TextView.markdown(`md-${key}`, text).selectable(true))));
  }

  side(p, d, on, t) {
    const heading = (text) => div().text_size(12).font_medium().text_color(t.muted).child(text);
    const none = (text) => div().text_size(12).text_color(t.dim).child(text);
    return v_flex().id("issue-side").w(240).flex_none().h_full().overflow_y_scrollbar().px(16).py(18).gap(18)
      .border_l(1).border_color(t.border)
      .child(v_flex().gap(6).child(heading("Agents"))
        .when(on.length === 0, (el) => el.child(none("None")))
        .children(on.map((a) => h_flex().id(`agent-${a.address}`).gap(6).px(6).py(3).items_center().rounded(6)
          .cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click(() => { run("agent.focus", { terminal: a.address }); closeOverlay(p.overlay); })
          .child(div().size(8).flex_none().rounded(4).bg(t[a.status] ?? t.idle))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(`${a.space_name} / ${a.pane_name ?? a.tab_name}`)))))
      .child(v_flex().gap(6).child(heading("Artifacts"))
        .when(d.artifacts.length === 0, (el) => el.child(none("None")))
        .children(d.artifacts.map((a) => div().text_size(12).child(a))))
      .child(v_flex().gap(6).child(heading("Created"))
        .child(d.created ? div().text_size(12).child(d.created) : none("Unknown")));
  }
}
