// One OpenSpec change laid out like a GitHub issue, in a single column for a sidebar block.
// Props: `selection` names the shared state that holds the change to show, as
// `{ on, root, change, archived }`: `on` the space's machine (null here), `root` the
// repository, `change` its name (the archive folder's name when archived). When that state
// changes, the block reads the change's files on that machine and, for an open change,
// `openspec status --change <change> --json` (issue.js parses both). Without a selection it
// asks for one.
// The header holds the name, the stage, the task progress and the schema. Below it come the
// agents labelled with the change (a click focuses one), the artifacts present, the proposal
// (an idea's idea.md), the tasks as a read-only checklist under their headings, then design.md
// and each spec delta, folded until clicked.
// `picker: true` puts a change picker on top, which writes the selection itself: a field
// showing the picked change that opens a filterable list of the shown repository's changes,
// open ones first and archived after. The shown repository is the one the project view picker
// shows for the shown space (repo-view.js), read in the session's checkout there; before wb-side
// published any, it is the space's folder. The picker preselects the focused terminal's
// `herdr.change` label when that terminal works in the shown repository and follows it to another
// change, unless the person picked a different change by hand: that pick holds until they pick
// the agent's change again or the space or repository changes. A new space or repository starts
// on the agent's change, else on the last pick there (kept in localStorage).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView, InputState, Input, ScrollHandle } from "gpui-base";
import { agents, checking, exec, focused, home, panes, props, readTextFile, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { agentsOn, artifacts, changeDir, parseMeta, parseTasks, specDeltas, stage } from "./issue.js";
import { COLUMNS, board, command, labelledAgents, parse, spaceFolder } from "./board.js";
import { REPO_VIEW, SESSION_REPOS, shownRepoOf, within } from "./repo-view.js";

// Each stage's label and theme colour.
const STAGES = {
  idea: { label: "Idea", color: "ansi5" },
  proposed: { label: "Proposed", color: "ansi4" },
  progress: { label: "In progress", color: "working" },
  ready: { label: "Ready to archive", color: "accent" },
  archived: { label: "Archived", color: "muted" },
};

// The picker list's row height, and how many rows show before it scrolls.
const ROW = 30, TALL = 12;

const selectionKey = (s) => (s ? JSON.stringify([s.on ?? null, s.root, s.change, Boolean(s.archived)]) : null);

// The last pick's key in localStorage: the space and the repository's folder.
const pickKey = (target) => `${target.space}\n${target.folder ?? ""}`;

function savedPicks() {
  try {
    const picks = JSON.parse(localStorage.getItem("picks") ?? "{}");
    if (picks && typeof picks === "object" && !Array.isArray(picks)) return picks;
  } catch {}
  return {};
}

export default class ChangeIssue extends View {
  init(given, cx) {
    // A block can start with empty init props; props() holds the layout's.
    const p = given && Object.keys(given).length ? given : props();
    this.selection = p?.selection ?? null;
    this.data = null;
    this.error = null;
    this.key = undefined;
    // The folded sections the person opened, by key (`design`, `spec:<cap>`).
    this.opened = new Set();
    if (p?.picker) {
      // `target`: the shown repository as `{ key, space, on, folder, repo }`, `repo` its
      // repo-view.js entry (null before wb-side published one); `root` and `cards`: its changes;
      // `fresh`: its changes have not been read since it became the target.
      this.picker = { target: undefined, root: null, cards: [], loading: false, error: null, fresh: false,
        open: false, at: 0, hand: null, followed: undefined, scroll: ScrollHandle.new() };
      this.input = InputState.new({ placeholder: "Find a change…" });
      this.input.on("change", (_e, cx) => { this.picker.at = 0; cx.notify(); });
      this.input.on("submit", (_e, cx) => { this.pick(this.matches()[this.picker.at]); cx.notify(); });
    }
  }

  selected() {
    return this.selection ? shared(this.selection) ?? null : null;
  }

  select(sel) {
    if (this.selection && selectionKey(sel) !== selectionKey(this.selected())) setShared(this.selection, sel);
  }

  // Shows what the shared selection names, read again when it changes.
  follow(cx) {
    const sel = this.selected();
    const key = selectionKey(sel);
    if (key === this.key) return;
    this.key = key;
    this.data = null;
    this.error = null;
    this.opened = new Set();
    if (sel?.root && sel?.change) this.load(sel, key, cx);
  }

  load({ on = null, root, change, archived = false }, key, cx) {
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
        if (this.key !== key) return;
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
        if (this.key === key) this.error = String(e?.message ?? e);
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

  // The picker follows the shown repository: another space or repository clears the selection
  // and reads its changes.
  followSpace(cx) {
    const pk = this.picker;
    const space = spaces().find((s) => s.active);
    const repo = shownRepoOf({ space, published: shared(SESSION_REPOS), picks: shared(REPO_VIEW), focused: focused(), terminals: terminals(), panes: panes() });
    const folder = repo ? repo.folder : space ? spaceFolder(space, panes()) : null;
    const on = repo ? repo.machine : space?.machine ?? null;
    const next = space ? { key: `${space.id}\n${on ?? ""}\n${folder ?? ""}`, space: space.id, on, folder, repo } : null;
    if ((next?.key ?? null) === (pk.target?.key ?? null)) return;
    const fresh = pk.target?.space !== next?.space || Boolean(repo || pk.target?.repo);
    pk.target = next;
    pk.root = null;
    pk.cards = [];
    pk.error = null;
    if (fresh) {
      pk.hand = null;
      pk.followed = undefined;
      pk.fresh = true;
      if (!checking()) this.select(null);
    }
    if (next) this.readChanges(cx);
  }

  readChanges(cx) {
    const pk = this.picker, target = pk.target;
    if (pk.loading || !target) return;
    pk.loading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec(command.cmd, command.args, { cwd: target.folder ?? undefined, on: target.on });
        if (pk.target !== target) return;
        const { root, changes } = parse(r.stdout, r.stderr);
        const cols = board(changes, labelledAgents(agents(), terminals()));
        pk.root = root;
        pk.cards = COLUMNS.flatMap((c) => cols[c.id].map((card) => ({ ...card, stage: card.ready ? "ready" : c.id })));
        pk.error = root ? null : "No OpenSpec repository here";
        if (pk.fresh && root) {
          pk.fresh = false;
          const picks = savedPicks();
          const name = this.agentChange() ?? picks[pickKey(target)] ?? picks[target.space];
          const card = pk.cards.find((c) => c.name === name);
          if (card) this.select(this.selectionOf(card));
        }
      } catch (e) {
        if (pk.target === target) pk.error = String(e?.message ?? e);
      } finally {
        pk.loading = false;
        cx.notify();
        // The target changed while this read ran: read the new one.
        if (pk.target && pk.target !== target) this.readChanges(cx);
      }
    });
  }

  // The `herdr.change` label of the focused terminal, or null. Null too when the terminal's
  // `herdr.folder` lies outside the shown repository.
  agentChange() {
    const address = focused()?.terminal;
    if (!address) return null;
    const labels = terminals().find((t) => t.address === address)?.labels;
    const repo = this.picker?.target?.repo, folder = labels?.["herdr.folder"];
    if (repo && folder && !within(folder, repo.folder) && !within(folder, repo.root)) return null;
    return labels?.["herdr.change"] || null;
  }

  // Selects the focused agent's change when its label names another one, unless a hand pick holds.
  followAgent() {
    const pk = this.picker;
    if (!pk.root) return;
    const label = this.agentChange();
    if (label === pk.followed) return;
    pk.followed = label;
    if (!label || pk.hand) return;
    const card = pk.cards.find((c) => c.name === label && !c.archived);
    if (card) this.select(this.selectionOf(card));
  }

  selectionOf(card) {
    const pk = this.picker;
    return { on: pk.target.on, root: pk.root, change: card.name, archived: card.archived };
  }

  // A pick by hand: it holds against the agent's label until it picks that change again.
  pick(card) {
    const pk = this.picker;
    if (!card) return;
    this.select(this.selectionOf(card));
    pk.hand = card.name === this.agentChange() ? null : card.name;
    if (!checking()) localStorage.setItem("picks", JSON.stringify({ ...savedPicks(), [pickKey(pk.target)]: card.name }));
    this.closePicker();
  }

  openPicker(cx) {
    const pk = this.picker;
    pk.open = true;
    pk.at = 0;
    this.input.set_value("");
    this.input.focus();
    this.readChanges(cx);
  }

  closePicker() {
    this.picker.open = false;
    this.input.blur();
  }

  // The cards whose name holds every word typed, in list order.
  matches() {
    const words = this.input.value().toLowerCase().split(/\s+/).filter(Boolean);
    return this.picker.cards.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
  }

  render(cx) {
    const t = theme();
    if (this.picker) {
      this.followSpace(cx);
      this.followAgent();
    }
    this.follow(cx);
    const sel = this.selected();
    const d = this.data;
    const on = d && sel ? agentsOn(sel.change, agents(), terminals()) : [];
    const body = this.picker?.open ? this.pickerList(t)
      : !sel ? div().p(16).text_color(t.dim).child(this.picker?.error ?? "Select a change")
      : !d ? div().p(16).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? "Reading the change…")
      : v_flex().id("issue-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.header(sel, d, on, t))
        .child(this.main(d, on, t));
    return v_flex().id("change-issue").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(Boolean(this.picker), (el) => el.child(this.field(sel, t)))
      .child(body);
  }

  // The picker's field: the picked change, or the filter while the list is open.
  field(sel, t) {
    const pk = this.picker;
    const shape = (el) => el.h(32).flex_none().px(10).gap(8).items_center().rounded(8).border_1().bg(t.background);
    return div().flex_none().px(10).pt(10).pb(8).border_b(1).border_color(t.border)
      .child(pk.open
        ? shape(h_flex().id("pick-field").border_color(t.accent))
          .on_key_down((e, cx) => {
            const n = this.matches().length;
            if (e.key === "escape") this.closePicker();
            else if ((e.key === "down" || e.key === "up") && n) {
              pk.at = (pk.at + (e.key === "down" ? 1 : n - 1)) % n;
              pk.scroll.scroll_to_item(pk.at);
            } else return;
            cx.stop_propagation();
            cx.notify();
          })
          .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground))
          .child(div().id("pick-close").flex_none().px(6).py(1).rounded(6).text_size(11).text_color(t.muted).cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { this.closePicker(); cx.notify(); }).child("Esc"))
        : shape(h_flex().id("pick-field").border_color(t.input).cursor_pointer())
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.openPicker(cx); cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().text_color(sel ? t.foreground : t.dim).child(sel?.change ?? "Pick a change"))
          .child(svg("mods/files/chevron-down.svg").size(12).flex_none().text_color(t.dim)));
  }

  pickerList(t) {
    const pk = this.picker;
    const rows = this.matches();
    const picked = this.selected()?.change;
    pk.at = Math.max(0, Math.min(pk.at, rows.length - 1));
    const note = pk.error ?? (pk.loading && !pk.cards.length ? "Reading changes…" : rows.length ? null : "No change matches");
    return v_flex().flex_1().min_h(0).px(10).py(8).gap(6)
      .when(note !== null, (el) => el.child(div().px(4).text_size(12).text_color(pk.error ? t.ansi1 : t.dim).child(note)))
      .when(rows.length > 0, (el) => el.child(v_flex().id("pick-list").flex_none().h(Math.min(rows.length, TALL) * ROW)
        .overflow_y_scrollbar().track_scroll(pk.scroll)
        .children(rows.map((card, i) => {
          const s = STAGES[card.stage];
          return h_flex().id(`pick-${card.archived ? "a" : "o"}-${card.name}`).flex_none().h(ROW).px(8).gap(8).items_center()
            .rounded(7).cursor_pointer()
            .when(i === pk.at, (r) => r.bg(t.hover)).hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => { this.pick(card); cx.notify(); })
            .child(div().flex_1().min_w(0).truncate().when(card.name === picked, (n) => n.font_semibold()).child(card.name))
            .when(card.total > 0, (r) => r.child(div().flex_none().text_size(11.5).text_color(t.muted).child(`${card.completed}/${card.total}`)))
            .child(div().flex_none().text_size(11.5).text_color(t[s.color]).child(s.label));
        }))));
  }

  header(sel, d, on, t) {
    const where = `${sel.on ? `${sel.on}: ` : ""}${(sel.root ?? "").replace(home(), "~")}`;
    const s = STAGES[stage({ archived: Boolean(sel.archived), schema: d.schema, done: d.tasks.done, total: d.tasks.total, agents: on.length })];
    const share = d.tasks.total ? d.tasks.done / d.tasks.total : 0;
    return v_flex().flex_none().px(16).pt(14).pb(12).gap(8).border_b(1).border_color(t.border)
      .child(div().text_size(17).font_semibold().child(sel.change))
      .child(h_flex().gap(8).items_center().text_size(12).text_color(t.muted)
        .child(div().flex_none().px(8).py(1).rounded_full().border(1).border_color(t[s.color]).text_color(t[s.color])
          .font_medium().child(s.label))
        .when(d.tasks.total > 0, (row) => row.child(div().flex_none().child(`${d.tasks.done} of ${d.tasks.total} tasks`)))
        .when(Boolean(d.schema), (row) => row.child(div().flex_none().text_color(t.dim).child(d.schema)))
        .when(Boolean(d.created), (row) => row.child(div().flex_1().min_w(0).truncate().text_right().text_color(t.dim).child(d.created))))
      .when(d.tasks.total > 0, (el) => el.child(div().h(4).w_full().rounded(2).bg(t.border)
        .child(div().h_full().w(`${Math.round(share * 100)}%`).rounded(2).bg(s.color === "accent" ? t.accent : t.muted))))
      .child(div().truncate().text_size(11.5).text_color(t.dim).child(where));
  }

  main(d, on, t) {
    const body = d.idea ?? d.proposal;
    const bodyName = d.idea ? "idea.md" : "proposal.md";
    const heading = (text) => div().text_size(12).font_medium().text_color(t.muted).child(text);
    const none = (text) => div().text_size(12).text_color(t.dim).child(text);
    return v_flex().flex_none().px(16).py(14).gap(16)
      .child(v_flex().flex_none().gap(4).child(heading("Agents"))
        .when(on.length === 0, (el) => el.child(none("None")))
        .children(on.map((a) => h_flex().id(`agent-${a.address}`).gap(6).px(6).py(2).items_center().rounded(6)
          .cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click(() => run("agent.focus", { terminal: a.address }))
          .child(div().size(8).flex_none().rounded(4).bg(t[a.status] ?? t.idle))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(`${a.space_name} / ${a.pane_name ?? a.tab_name}`)))))
      .child(v_flex().flex_none().gap(4).child(heading("Artifacts"))
        .when(d.artifacts.length === 0, (el) => el.child(none("None")))
        .when(d.artifacts.length > 0, (el) => el.child(h_flex().flex_wrap().gap(4)
          .children(d.artifacts.map((a) => div().px(6).py(1).rounded(5).bg(t.surface).text_size(11.5).text_color(t.muted).child(a))))))
      .child(body ? this.box(bodyName, TextView.markdown("body", body).selectable(true), t)
        : div().text_color(t.dim).child("No proposal yet"))
      .when(d.tasks.total > 0, (el) => el.child(this.tasks(d.tasks, t)))
      .when(Boolean(d.design), (el) => el.child(this.fold("design", "design.md", d.design, t)))
      .children(d.deltas.filter((s) => s.text).map((s) => this.fold(`spec:${s.cap}`, `specs/${s.cap}`, s.text, t)));
  }

  // A bordered card with a file name strip on top, like a comment on an issue.
  box(name, content, t) {
    return v_flex().flex_none().w_full().rounded(8).border(1).border_color(t.border).overflow_hidden()
      .child(div().px(12).py(6).bg(t.surface).border_b(1).border_color(t.border).text_size(12).text_color(t.muted).child(name))
      .child(div().px(12).py(10).child(content));
  }

  tasks(tasks, t) {
    return v_flex().flex_none().gap(8)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().text_size(14).child("Tasks"))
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
      .child(h_flex().id(`fold-${key}`).px(12).py(6).gap(8).items_center().bg(t.surface).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { if (open) this.opened.delete(key); else this.opened.add(key); cx.notify(); })
        .child(svg(`mods/files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().font_medium().child(title)))
      .when(open, (el) => el.child(div().px(12).py(10).border_t(1).border_color(t.border)
        .child(TextView.markdown(`md-${key}`, text).selectable(true))));
  }
}
