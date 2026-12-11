// The agent monitor: every running agent on every machine, waiting ones first with an accent
// mark, each with its state, its progress over the tasks it declared (`herdr.tasks`) and a
// `→ <change>` mark per change it wrote to without a change of its own (`herdr.touched`).
// A click shows the agent and switches the centre stack to the cockpit.
// The declared tasks are counted from `<herdr.folder>/openspec/changes/<change>/tasks.md`,
// read on the agent's machine every 15 seconds while the window is shown.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, spaces, theme, run, readTextFile, window } from "herdr";
import { ordered, parseTasks, parseTouched, progress, tasksPath, STATE_WORDS } from "./monitor.js";

const REREAD_EVERY = 5; // ticks of 3 s

const keyOf = (machine, path) => `${machine ?? ""}\n${path}`;

export default class AgentMonitor extends View {
  init(_props, cx) {
    this.texts = new Map(); // keyOf(machine, path) -> tasks.md text, or null when unreadable
    this.ticks = 0;
    cx.timer.every(3000, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // Every agent with what the rows need, in display order.
  rows() {
    const labels = new Map(terminals().map((t) => [t.address, t.labels ?? {}]));
    const spaceById = new Map(spaces().map((s) => [s.id, s]));
    return ordered(agents()).map((a) => {
      const l = labels.get(a.address) ?? {}, space = spaceById.get(a.space);
      const tab = space?.tabs.find((t) => t.id === a.tab);
      const tasks = parseTasks(l["herdr.tasks"]), folder = l["herdr.folder"] || null;
      return {
        agent: a,
        machine: space?.machine ?? null,
        name: a.pane_name || (tab?.named ? a.tab_name : null) || a.program?.name || a.app || "Agent",
        tasks,
        path: tasks && folder ? tasksPath(folder, tasks.change) : null,
        touched: parseTouched(l["herdr.touched"]),
      };
    });
  }

  // Reads the tasks.md of agents that are new to the monitor at once, and all of them every
  // REREAD_EVERY ticks while the window is shown.
  tick(cx) {
    const all = this.ticks++ % REREAD_EVERY === 0 && window()?.visible !== false;
    const wanted = new Map();
    for (const r of this.rows()) if (r.path) wanted.set(keyOf(r.machine, r.path), r);
    const due = [...wanted].filter(([k]) => all || !this.texts.has(k));
    if (!due.length) return;
    cx.spawn(async (cx) => {
      for (const [k, r] of due) {
        this.texts.set(k, await readTextFile(r.path, { on: r.machine }).catch(() => null));
      }
      for (const k of this.texts.keys()) if (!wanted.has(k)) this.texts.delete(k);
      cx.notify();
    });
  }

  show(address) {
    run("agent.focus", { terminal: address });
    run("layout.select", { stack: "center", child: "cockpit" });
  }

  row(r, t) {
    const a = r.agent, waiting = a.status === "blocked", p = a.program;
    const text = r.path ? this.texts.get(keyOf(r.machine, r.path)) : null;
    const count = r.tasks && typeof text === "string" ? progress(text, r.tasks.ids) : null;
    const where = r.machine ? `${r.machine} · ${a.space_name}` : a.space_name;
    return h_flex().id(`agent-${a.address}`).px(8).py(6).gap(8).items_center().rounded(8)
      .border(1).border_color(waiting ? t.accent : t.border)
      .bg(a.focused ? t.selected : t.surface).hover((s) => s.bg(t.hover))
      .on_click(() => this.show(a.address))
      .child(div().size(8).flex_none().rounded(4).bg(waiting ? t.accent : a.status === "working" ? t.foreground : t.muted)
        .when(a.status === "working", (el) => el.loop("opacity", { from: 0.3, to: 1, period: 1200 })))
      .when(Boolean(p?.icon), (el) => el.child(p.tint ? svg(p.icon).size(14).flex_none().text_color(t.muted) : image(p.icon).size(14).flex_none()))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).text_color(t.foreground).when(waiting, (el) => el.font_semibold()).child(r.name))
        .child(div().truncate().text_size(11.5).text_color(waiting ? t.accent : t.muted)
          .child([where, STATE_WORDS[a.status] ?? a.status, ...r.touched.map((n) => `→ ${n}`)].join(" · "))))
      .when(Boolean(count), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted)
        .child(`${count.done} of ${count.total}`)));
  }

  render(_cx) {
    const t = theme(), rows = this.rows();
    const waiting = rows.filter((r) => r.agent.status === "blocked").length;
    return v_flex().id("agent-monitor").size_full().p(8).gap(6).bg(t.chrome)
      .child(h_flex().px(4).gap(6).items_center().text_size(11.5).text_color(t.muted)
        .child(div().flex_1().child(`Agents · ${rows.length}`))
        .when(waiting > 0, (el) => el.child(div().px(6).rounded(8).bg(t.accent).text_color(t.accent_foreground)
          .child(`${waiting} waiting`))))
      .child(v_flex().id("agent-monitor-list").flex_1().min_h(0).gap(4).overflow_y_scrollbar()
        .when(rows.length === 0, (el) => el.child(div().px(4).text_size(12).text_color(t.muted).child("No agent runs.")))
        .children(rows.map((r) => this.row(r, t))));
  }
}
