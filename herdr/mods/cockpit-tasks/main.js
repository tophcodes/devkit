// The tasks of the cockpit agent's OpenSpec change, at the top of the cockpit column.
//
// The cockpit agent is the one an agent block shows (`focused().agent`), else the first agent in
// the shown tab. Its change and claimed tasks come from its labels (`herdr.change`,
// `herdr.tasks`), the tasks from `<herdr.folder>/openspec/changes/<change>/tasks.md`, read on the
// agent's machine every 5 seconds. Claimed tasks carry an accent bar. Without a change, or when
// tasks.md cannot be read, the block hides itself (`layout.hide` on its own id) and shows again
// once there is one.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, focused, theme, run, readTextFile, checking } from "herdr";
import { machineOf, agentChange, parseTasks } from "./tasks.js";

const BLOCK = "cockpit-tasks";
const POLL_MS = 5000;

const sourceKey = (w) => (w ? `${w.address} ${w.path}` : "none");

function cockpitAgent() {
  const f = focused();
  if (!f) return null;
  const all = agents();
  return all.find((a) => a.address === f.agent) ?? all.find((a) => a.space === f.space && a.tab === f.tab) ?? null;
}

export default class CockpitTasks extends View {
  init(_props, cx) {
    this.pending = null; // the source a read is under way for
    this.source = null; // { address, change, path, machine } the tasks were read for
    this.tasks = null; // parsed tasks.md, null while unread or unreadable
    this.shown = null; // whether this block is shown, as this mod last set it
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => this.refresh(cx));
  }

  // Where the agent's tasks.md is, or null when the agent has no change or no folder label.
  where() {
    const agent = cockpitAgent();
    if (!agent) return null;
    const labels = terminals().find((t) => t.address === agent.address)?.labels ?? {};
    const claim = agentChange(labels);
    const folder = labels["herdr.folder"];
    if (!claim || !folder) return null;
    return { address: agent.address, ...claim, machine: machineOf(agent.address), path: `${folder}/openspec/changes/${claim.change}/tasks.md` };
  }

  refresh(cx) {
    const where = this.where();
    this.pending = sourceKey(where);
    cx.spawn(async (cx) => {
      let tasks = null;
      if (where) {
        try {
          const text = await readTextFile(where.path, { on: where.machine });
          tasks = text === null ? null : parseTasks(text);
        } catch {}
      }
      this.source = where;
      this.tasks = tasks;
      this.pending = null;
      this.show(Boolean(where && tasks));
      cx.notify();
    });
  }

  show(visible) {
    if (visible === this.shown) return;
    this.shown = visible;
    run(visible ? "layout.show" : "layout.hide", { id: BLOCK });
  }

  render(cx) {
    // Another agent or change than the one read: read again now, not at the next poll.
    const now = sourceKey(this.where());
    if (!checking() && now !== sourceKey(this.source) && now !== this.pending) this.refresh(cx);
    const t = theme();
    const src = this.source;
    const tasks = this.tasks ?? [];
    const done = tasks.filter((x) => x.done).length;
    const claimed = new Set(src?.claimed ?? []);
    const rows = [];
    let section;
    tasks.forEach((task, i) => {
      if (task.section !== section) {
        section = task.section;
        if (section) rows.push(div().pt(rows.length ? 8 : 2).pb(2).text_size(11).font_semibold().text_color(t.dim).truncate().child(section));
      }
      const mine = task.id && claimed.has(task.id);
      rows.push(h_flex().id(`task-${i}`).gap(6).py(2).pl(4).items_start().text_size(12.5)
        .border_l(2).border_color(mine ? t.accent : t.background)
        .child(div().w(14).flex_none().text_color(task.done ? t.done : t.dim).child(task.done ? "✓" : "○"))
        .when(Boolean(task.id), (el) => el.child(div().flex_none().text_color(t.muted).child(task.id)))
        .child(div().flex_1().min_w(0).text_color(task.done ? t.muted : t.foreground).child(task.text)));
    });
    return v_flex().id("root").size_full().min_h(0).bg(t.background)
      .child(h_flex().h(32).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(src?.change ?? "No change"))
        .child(div().flex_none().text_size(12).text_color(t.muted).child(tasks.length ? `${done}/${tasks.length}` : "")))
      .child(v_flex().id("task-list").flex_1().min_h(0).px(8).py(4).overflow_y_scrollbar().children(rows));
  }
}
