// Copyright (c) 2026 Douglas Cunha
// Licensed under the MIT License; the full text is in herdr/LICENSES/MIT-quick-actions.txt.
// Modified from the quick-actions mod of herdr-powertools.
//
// Quick actions: saved commands of a project (a folder on a machine), run with one click in a
// new tab or as a background job on the project's machine.
//
// Parts (props.part):
//   "status"  the bottom-bar segment, at most 28 px high. It opens the list for the focused
//             space and watches the running jobs.
//   "list"    the popup: the project's actions, each job's state, and a job's output.
//             Props { space, machine, folder }: the space the popup belongs to.
//   "edit"    the dialog that adds, changes and removes an action.
//             Props { space, machine, folder, action? }: no action adds one.
// Without props (mod.open, the palette), the list opens for the focused space.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, TextareaState, ScrollHandle } from "gpui-base";
import { theme, props, focused, spaces, run, hc, home, notify, checking, openOverlay, closeOverlay, shared } from "herdr";
import { actionsOf, newId, problems, projectOf, sameProject, shortFolder, tabArgs, withAction, withoutAction } from "./actions.js";
import { probeJob, readOutput, startJob, stateText, stopJob } from "./jobs.js";
import * as S from "./store.js";
import * as U from "./ui.js";

const POLL_MS = 2000; // how often the segment looks at running jobs
const OUTPUT_MS = 1000; // how often an open output follows a running job
const LIST_W = 540;
const OUTPUT_H = 420;
const MAX_LINES = 600; // the last lines the output view draws

const spawn = (cx, fn) => cx.spawn(async (cx) => {
  try { await fn(cx); } catch (e) { notify({ title: "Quick actions", body: String(e?.message ?? e), level: "error", timeout: 8000 }); }
});

/** The focused space, else the shown one. */
function currentSpace() {
  const all = spaces();
  const id = focused()?.space;
  return all.find((s) => s.id === id) ?? all.find((s) => s.active) ?? null;
}

const where = (p) => `${p.machine ?? "this machine"} · ${shortFolder(p.folder, p.machine ? null : home())}`;

/** The popup or dialog for a space: { space, machine, folder }. */
function spaceProps(space) {
  const p = projectOf(space);
  return { space: space.id, machine: p.machine, folder: p.folder };
}

export default class QuickActions extends View {
  init(given, cx) {
    this.props = (given && Object.keys(given).length ? given : props()) || {};
    this.part = ["status", "edit"].includes(this.props.part) ? this.props.part : "list";
    this.handle = cx.focus_handle();
    if (this.part === "status") return this.initStatus(cx);
    if (!this.props.space) {
      const s = currentSpace();
      if (s) this.props = { ...this.props, ...spaceProps(s) };
    }
    this.project = this.props.space ? { machine: this.props.machine ?? null, folder: this.props.folder ?? "" } : null;
    if (this.part === "edit") return this.initEdit(cx);
    this.initList(cx);
  }

  // ---- the segment ------------------------------------------------------------------------

  initStatus(cx) {
    this.polling = false;
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => this.poll(cx));
  }

  /** Looks at every running job once; a finished one keeps its output and posts a toast. */
  poll(cx) {
    const running = Object.entries(S.jobs()).filter(([, j]) => j?.status === "running" && j.address);
    if (this.polling || !running.length) return;
    this.polling = true;
    cx.spawn(async (cx) => {
      try {
        for (const [id, job] of running) {
          const end = await probeJob(hc, job);
          if (!end) continue;
          const { output, ...fields } = end;
          await S.saveOutput(id, output).catch(() => null);
          S.putJob(id, fields);
          const ok = fields.status === "ok" || fields.status === "stopped";
          notify({
            title: `Quick action: ${job.name}`,
            body: ok ? stateText({ ...job, ...fields }) : `${stateText({ ...job, ...fields })}. The list shows its output.`,
            level: ok ? "info" : "error",
            timeout: ok ? 5000 : 10000,
          });
        }
      } finally {
        this.polling = false;
        cx.notify();
      }
    });
  }

  statusView(t) {
    const space = currentSpace();
    const project = space ? projectOf(space) : null;
    const mine = project ? Object.values(S.jobs()).filter((j) => sameProject(j, project)) : [];
    const running = mine.filter((j) => j.status === "running").length;
    const failed = !running && mine.some((j) => j.status === "failed" || j.status === "lost");
    const color = running ? t.accent : failed ? t.ansi1 : t.muted;
    return h_flex().id("qa-status").size_full().items_center().justify_center()
      .child(h_flex().id("qa-open").h(22).px(9).gap(6).items_center().rounded(11).cursor_pointer()
        .border_1().border_color(t.border).bg(t.surface).text_size(12).text_color(color)
        .hover((s) => s.bg(t.hover))
        .tooltip(space ? `Quick actions of ${where(project)}` : "Quick actions: no space is shown")
        .on_click(() => {
          const s = currentSpace();
          if (s) openOverlay({ mod: S.MOD, kind: "popup", width: LIST_W, props: { part: "list", ...spaceProps(s) } });
        })
        .child(running
          ? svg(U.icon("refresh")).size(12).spin(900).text_color(color)
          : svg(U.icon("actions")).size(13).text_color(color))
        .child(running ? `${running} running` : "Actions")
        .when(failed, (el) => el.child(div().size(6).rounded(3).bg(t.ansi1))));
  }

  // ---- the list popup ---------------------------------------------------------------------

  initList(cx) {
    this.view = "list";
    this.actions = [];
    this.error = null;
    this.rev = undefined;
    this.outputId = null;
    this.outputText = null;
    this.scroll = ScrollHandle.new();
    this.reload(cx);
    if (checking()) return;
    cx.timer.every(OUTPUT_MS, (cx) => {
      if (this.view === "output") this.followOutput(cx);
      else if (Object.values(S.jobs()).some((j) => j?.status === "running")) cx.notify(); // the running time
    });
  }

  /** Reads the data file again when another copy saved it. */
  reload(cx) {
    const rev = shared(S.KEY.rev) ?? null;
    if (rev === this.rev) return;
    this.rev = rev;
    cx.spawn(async (cx) => {
      // Started from render(): a sleep first, so the rest runs as this view.
      await cx.sleep(0);
      const r = await S.load();
      this.error = r.error ?? null;
      if (r.data && this.project) this.actions = actionsOf(r.data, this.project);
      cx.notify();
    });
  }

  close_() {
    if (this.props.overlay) closeOverlay(this.props.overlay);
  }

  runAction(cx, a) {
    const space = this.props.space;
    if (!space || !this.project) return;
    if (a.target === "tab") {
      run("tab.new", tabArgs(space, this.project, a));
      this.close_();
      return;
    }
    if (S.jobs()[a.id]?.status === "running") { this.openOutput(cx, a.id); return; }
    const project = this.project;
    spawn(cx, async (cx) => {
      S.putJob(a.id, { ...(await startJob(hc, project, a)), stopping: false });
      await S.dropOutput(a.id);
      cx.notify();
    });
  }

  openEdit(a) {
    const base = { part: "edit", space: this.props.space, machine: this.project.machine, folder: this.project.folder };
    this.close_();
    openOverlay({ mod: S.MOD, kind: "dialog", width: 560, props: a ? { ...base, action: a } : base });
  }

  openOutput(cx, id) {
    this.view = "output";
    this.outputId = id;
    this.outputText = null;
    this.followOutput(cx, true);
    cx.notify();
  }

  /** Reads the output: live from the terminal while the job runs, else the saved file. */
  followOutput(cx, first = false) {
    const id = this.outputId;
    const job = id ? S.jobs()[id] : null;
    if (!job || this.reading) return;
    if (!first && job.status !== "running" && this.readAt > (job.ended ?? 0)) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        this.outputText = job.status === "running" ? await readOutput(hc, job.address) : await S.savedOutput(id);
      } finally {
        this.readAt = Date.now();
        this.reading = false;
        cx.notify();
      }
    });
  }

  jobChip(t, a, i) {
    const job = S.jobs()[a.id];
    if (!job) return null;
    const color = job.status === "running" ? t.accent : job.status === "ok" ? t.ansi2 : job.status === "stopped" ? t.muted : t.ansi1;
    return h_flex().id(`qa-job-${i}`).flex_none().h(20).px(7).gap(5).items_center().rounded(10).cursor_pointer()
      .border_1().border_color(t.border).text_size(11).text_color(color)
      .hover((s) => s.bg(t.hover))
      .tooltip("Show the output")
      .on_click((_e, cx) => { cx.stop_propagation(); this.openOutput(cx, a.id); })
      .when(job.status === "running", (el) => el.child(svg(U.icon("refresh")).size(10).spin(900).text_color(color)))
      .child(stateText(job));
  }

  row(t, a, i) {
    const running = S.jobs()[a.id]?.status === "running";
    const chip = this.jobChip(t, a, i);
    return h_flex().id(`qa-row-${i}`).w_full().px(12).py(9).gap(10).items_center().rounded(10)
      .border_1().border_color(t.border).bg(t.surface)
      .hover((s) => s.bg(t.hover))
      .child(div().size(28).flex_none().rounded(8).flex().items_center().justify_center().border_1().border_color(t.border).bg(t.raised)
        .child(svg(U.icon(a.target === "job" ? "server" : "terminal")).size(14).text_color(t.accent)))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(h_flex().min_w(0).gap(8).items_center()
          .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(a.name))
          .when(Boolean(chip), (el) => el.child(chip)))
        .child(div().min_w(0).truncate().font_family(U.mono()).text_size(11).text_color(t.dim).child(a.command.split("\n")[0])))
      .child(U.iconButton(t, `qa-edit-${i}`, "pencil", "Edit", () => this.openEdit(a)))
      .child(running
        ? U.iconButton(t, `qa-run-${i}`, "refresh", "Running: show the output", (cx) => this.openOutput(cx, a.id), t.accent)
        : U.iconButton(t, `qa-run-${i}`, "play", a.target === "job" ? "Run in the background" : "Run in a new tab", (cx) => this.runAction(cx, a), t.accent));
  }

  header(t, left, title, sub, ...right) {
    return h_flex().w_full().h(52).px(14).gap(10).items_center().flex_none().border_b(1).border_color(t.border)
      .when(Boolean(left), (el) => el.child(left))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(14).font_semibold().text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(sub)))
      .children(right.filter(Boolean));
  }

  listView(t) {
    if (!this.project) {
      return v_flex().w_full().p(16).text_size(12.5).text_color(t.dim).child("No space is shown, so there is no project to list actions for.");
    }
    const notice = this.error
      ? h_flex().mx(14).mt(10).gap(8).p(10).items_center().rounded(8).border_1().border_color(t.ansi1)
        .child(svg(U.icon("alert")).size(14).flex_none().text_color(t.ansi1))
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child(this.error))
      : null;
    const body = this.actions.length
      ? v_flex().id("qa-list").w_full().max_h(360).overflow_y_scrollbar().track_scroll(this.scroll).p(12).gap(6)
        .children(this.actions.map((a, i) => this.row(t, a, i)))
      : v_flex().w_full().p(20).gap(4).items_center()
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("No actions for this folder yet"))
        .child(div().text_size(12).text_color(t.dim).child("New saves a command to run here with one click."));
    return v_flex().w_full()
      .child(this.header(t, null, "Quick actions", where(this.project),
        this.error ? null : U.button(t, "qa-new", "New", () => this.openEdit(null), { kind: "primary", iconName: "plus" })))
      .when(Boolean(notice), (el) => el.child(notice))
      .child(body);
  }

  outputView(t) {
    const job = S.jobs()[this.outputId] ?? null;
    const lines = String(this.outputText ?? "").split(/\r?\n/);
    const cut = Math.max(0, lines.length - MAX_LINES);
    const text = this.outputText == null
      ? div().text_size(12).text_color(t.dim).child("Reading the output…")
      : !this.outputText.trim()
        ? div().text_size(12).text_color(t.dim).child(job?.status === "running" ? "No output yet." : "No output.")
        : v_flex().w_full().font_family(U.mono()).text_size(11).text_color(t.foreground)
          .when(cut > 0, (el) => el.child(div().text_color(t.dim).child(`${cut} older lines are left out.`)))
          .children(lines.slice(cut).map((l) => div().w_full().whitespace_normal().child(l || " ")));
    const back = U.iconButton(t, "qa-out-back", "back", "Back to the list", (cx) => { this.view = "list"; this.outputId = null; cx.notify(); });
    const stop = job?.status === "running" && !job.stopping
      ? U.button(t, "qa-out-stop", "Stop", (cx) => spawn(cx, async () => { S.putJob(this.outputId, { stopping: true }); await stopJob(hc, job); }), { kind: "danger", iconName: "close" })
      : null;
    return v_flex().w_full().h(OUTPUT_H)
      .child(this.header(t, back, job?.name ?? "Output", job ? `${job.machine ?? "this machine"} · ${stateText(job)}` : "", stop))
      .child(v_flex().id("qa-output").flex_1().min_h(0).overflow_y_scrollbar().p(12)
        .child(div().w_full().p(10).rounded(8).border_1().border_color(t.border).bg(t.background).child(text)));
  }

  // ---- the edit dialog --------------------------------------------------------------------

  initEdit(cx) {
    const a = this.props.action ?? null;
    this.isNew = !a;
    this.draft = { id: a?.id ?? newId(), target: a?.target ?? "tab" };
    this.showProblems = false;
    this.removing = false;
    this.saving = false;
    this.name = InputState.new({ value: a?.name ?? "", placeholder: "just check" });
    this.name.on("change", (_e, cx) => cx.notify());
    this.name.on("submit", (_e, cx) => this.save(cx));
    this.command = TextareaState.new({ value: a?.command ?? "", placeholder: "just check", rows: 5 });
    this.command.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.after(40, () => this.name.focus());
  }

  collect() {
    return { ...this.draft, name: this.name.value().trim(), command: this.command.value().replace(/\s+$/, "") };
  }

  save(cx) {
    const d = this.collect();
    if (this.saving || !this.project) return;
    if (Object.keys(problems(d)).length) { this.showProblems = true; cx.notify(); return; }
    this.saving = true;
    const project = this.project;
    spawn(cx, async (cx) => {
      try {
        await S.update((data) => withAction(data, project, d));
        this.close_();
      } finally {
        this.saving = false;
        cx.notify();
      }
    });
  }

  remove(cx) {
    if (!this.removing) { this.removing = true; cx.notify(); return; }
    const id = this.draft.id;
    const project = this.project;
    spawn(cx, async () => {
      await S.update((data) => withoutAction(data, project, id));
      if (S.jobs()[id]?.status !== "running") { S.putJob(id, null); await S.dropOutput(id); }
      this.close_();
    });
  }

  editView(t) {
    const errs = this.showProblems ? problems(this.collect()) : {};
    const label = (text, hint) => v_flex().gap(2)
      .child(div().text_size(12.5).font_medium().text_color(t.foreground).child(text))
      .when(Boolean(hint), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(hint)));
    const error = (text) => (text ? div().text_size(11.5).text_color(t.ansi1).child(text) : null);
    const target = U.segmented(t, "qa-target", [{ value: "tab", label: "New tab" }, { value: "job", label: "Background job" }],
      this.draft.target, (v, cx) => { this.draft.target = v; cx.notify(); });
    return v_flex().w_full()
      .child(this.header(t, null, this.isNew ? "New quick action" : "Edit quick action", this.project ? where(this.project) : ""))
      .child(v_flex().w_full().p(16).gap(14)
        .child(v_flex().gap(6).child(label("Name")).child(U.field(t, this.name)).when(Boolean(errs.name), (el) => el.child(error(errs.name))))
        .child(v_flex().gap(6).child(label("Command", "Runs in sh, in the project's folder on its machine."))
          .child(U.area(t, this.command)).when(Boolean(errs.command), (el) => el.child(error(errs.command))))
        .child(v_flex().gap(6)
          .child(label("Runs in", this.draft.target === "job"
            ? "No tab: the list shows its state, and a click shows its output."
            : "A new tab in the space; the shell stays open after the command."))
          .child(target)))
      .child(h_flex().w_full().px(16).py(12).gap(8).items_center().flex_none().border_t(1).border_color(t.border)
        .when(!this.isNew, (el) => el.child(U.button(t, "qa-remove", this.removing ? "Click again to remove" : "Remove", (cx) => this.remove(cx), { kind: "danger", iconName: "trash" })))
        .child(div().flex_1())
        .child(U.button(t, "qa-cancel", "Cancel", () => this.close_()))
        .child(U.button(t, "qa-save", this.isNew ? "Add" : "Save", (cx) => this.save(cx), { kind: "primary", iconName: "check", disabled: this.saving })));
  }

  // ---- render -----------------------------------------------------------------------------

  render(cx) {
    const t = theme();
    if (this.part === "status") return this.statusView(t);
    if (this.part === "list") this.reload(cx);
    const body = this.part === "edit" ? this.editView(t) : this.view === "output" ? this.outputView(t) : this.listView(t);
    return v_flex().id("quick-actions").w_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .track_focus(this.handle)
      .child(body);
  }
}
