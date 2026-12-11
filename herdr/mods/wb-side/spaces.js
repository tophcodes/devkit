// The active sessions, adapted from Herdr's shipped spaces mod: one space is one session, one row
// at full width, in one list across machines. Worktrees sit under their checkout. A row shows the
// session's name and its agents' state; under it the registered projects it works in
// (lookups.js), else its folder, the branch where unusual and the machine with its connection
// state; under that its OpenSpec change's tasks as a segmented bar, then a line per running pt
// popup (popups.js). Click to show the session's tabs, right-click for its menu, drag to reorder.
// A popup opens over the work area once its session is shown; a click on its line opens it again.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, machines, panes, agents, terminals, run, openOverlay, exec, hc, shared, setShared, watchFolder, window, checking, layout, layoutOptions } from "herdr";
import { Lookups, projects } from "./lookups.js";
import { tildify } from "./projects.js";
import { findNode } from "./sidebar.js";
import { popupsOf, popupsToOpen } from "./popups.js";
import { showPopup } from "./popupview.js";

/** Shared `{ on, folder, project }`: the project whose board the main area shows; null shows
 *  the shown space's board. change-board follows it. */
export const PROJECT_BOARD = "change-board.project";

/** Shows a session: selects its space and returns the main area from the board to the tabs. */
export function showSession(id) {
  run("space.select", { id });
  if (shared(PROJECT_BOARD)) setShared(PROJECT_BOARD, null);
  const view = findNode(layout(), "view");
  if (view && view.active !== "tabs-view") run("layout.select", { stack: "view", child: "tabs-view" });
}

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
export function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

function spaceLocations(sp, ps) {
  const spaceByTab = new Map();
  const cwdBySpace = new Map();
  for (const s of sp) for (const tab of s.tabs ?? []) spaceByTab.set(tab.id, s.id);
  // Pane order decides the first live folder, even for a space with multiple tabs.
  for (const pane of ps) {
    const id = spaceByTab.get(pane.tab);
    if (id && pane.cwd && !cwdBySpace.has(id)) cwdBySpace.set(id, pane.cwd);
  }
  const locations = sp.map(s => {
    const machine = s.machine ?? null;
    const cwd = cwdBySpace.get(s.id) ?? s.folder;
    return { machine, cwd, key: JSON.stringify([machine, cwd]) };
  });
  return { spaceByTab, locations };
}
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

export const PALETTE = [
  ["ansi6", "Cyan"], ["ansi3", "Yellow"], ["ansi4", "Blue"],
  ["ansi5", "Magenta"], ["ansi2", "Green"], ["ansi1", "Red"],
];
export const DEFAULT_COLOR = PALETTE[0][0];
// A colored square with the space's first letter, or its leading emoji. Theme colors can be
// too pale under a letter, so color names map to one strong color per hue, light and dark alike.
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84" };
const lettersOn = () => layoutOptions().space_marks === "letter";
// The color a space shows: the swatches in its menu use the same one.
export const markFill = (t, color) => lettersOn() && STRONG[color ?? DEFAULT_COLOR] || colorFill(t, color);
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// White on the strong colors; on a custom color, whichever of white or near-black reads better.
const markInk = fill => /^#[0-9a-f]{6}$/i.test(fill) && !Object.values(STRONG).includes(fill) && luminance(fill) > 0.18 ? "#1b1b1b" : "#ffffff";
export const letterMark = (name, fill, size, text) => h_flex().size(size).flex_none().rounded(5).bg(fill)
  .items_center().justify_center().text_size(text).font_bold()
  .text_color(markInk(fill))
  .child(EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?"));

const colorFill = (t, color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
  ? color : t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR];

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

// A space speaks up only when something in it needs you.
function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

function tone(t, status) {
  return t[status] ?? t.unknown;
}

/** A project's mark: a rounded square in its colour (a theme key) holding its icon (one of
 *  herdr's shipped `icons/<name>.svg`), else its name's first letter, in the ink that reads
 *  on that colour. An icon gets less padding than a letter, so it fills more of the square. */
export function projectMark(t, p, size = 20) {
  const fill = t[p.color] ?? t[DEFAULT_COLOR];
  if (!p.icon) return letterMark(p.name || "?", fill, size, Math.round(size * 0.58 * 2) / 2);
  return h_flex().size(size).flex_none().rounded(5).bg(fill).items_center().justify_center()
    .child(svg(`icons/${p.icon}.svg`).size(Math.round(size * 0.75)).text_color(markInk(fill)));
}

/** The machine a session or project lives on, for another machine than this one. */
export const hostLabel = (t, machine) => h_flex().flex_none().gap(4).items_center().text_size(11).text_color(t.dim)
  .child(svg("mods/workspace-chrome/server.svg").size(11).flex_none()).child(machine);

/** A change's tasks as a bar of equal segments, the done ones filled, and "done/total" in a
 *  fixed-width slot, as the change board's cards draw it. */
export function taskBar(t, id, { change, done, total }) {
  const ready = done === total;
  return h_flex().id(id).gap(8).items_center().tooltip(change)
    .child(h_flex().flex_1().min_w(0).gap(2).items_center().children(Array.from({ length: total }, (_, i) =>
      div().flex_1().h(4).rounded(1).bg(i < done ? (ready ? t.accent : t.muted) : t.border))))
    .child(h_flex().w(44).flex_none().justify_end().text_size(11.5).text_color(t.muted).child(`${done}/${total}`));
}

export async function coreMachines() {
  const result = await hc(["machine", "ls", "--json"]);
  return result.code === 0 ? (JSON.parse(result.stdout).machines ?? []).filter(m => !m.temporary) : null;
}

export class SpaceList {
  constructor(cx, persist) {
    this.persist = persist;
    this.lookups = new Lookups();
    this.git = {}; // location key -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // location key -> when it was last looked at
    this.unsure = new Set(); // locations git couldn't answer for (a machine away)
    this.pending = new Set(); // locations to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its location key at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.activeAt = -1; // the active space's place among the list's children (rows, then machine lines), -1 when not drawn
    this.machines = [];
    this.machinesLoaded = false;
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    this.loginAt = null; // the row or machine line whose machine shows its login steps
    if (checking()) return;
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => { if (window()?.visible) this.refreshMachines(cx); });
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, cx => { if (window()?.visible) this.checkNew(cx); });
  }

  save(key, value) {
    if (this.persist) localStorage.setItem(key, JSON.stringify(value));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces(), ms = machines();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    this.openPopups(sp);
    const due = this.due(now, sp, panes(), ms);
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now, ms)) cx.notify();
  }

  // Opens the shown session's pt popups that have not been open yet. The opened ones are kept in
  // localStorage, so a reload of the mod does not open them again; `also` adds popups opened by hand.
  openPopups(sp, also = []) {
    let opened;
    try { opened = JSON.parse(localStorage.getItem("pt.opened") ?? "[]"); } catch {}
    if (!Array.isArray(opened)) opened = [];
    const { due, kept } = popupsToOpen(sp, terminals(), [...opened, ...also]);
    for (const p of due) showPopup(p.address);
    const next = [...kept, ...due.map((p) => p.address)];
    if (next.length !== opened.length || next.some((a, i) => a !== opened[i])) this.save("pt.opened", next);
  }

  // A pt popup under its session: its title; a click shows the session and opens the popup.
  popupLine(t, w, p, indent) {
    return h_flex().id(`popup-${p.address}`).pl(indent).gap(6).items_center().text_size(11.5).text_color(t.muted)
      .cursor_pointer().hover((s) => s.text_color(t.foreground)).tooltip(`Open ${p.title}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (!w.active) showSession(w.id);
        showPopup(p.address);
        this.openPopups(spaces(), [p.address]);
      })
      .child(svg("mods/workspace-chrome/terminal.svg").size(12).flex_none())
      .child(div().min_w(0).truncate().child(p.title));
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps, ms) {
    // Moved there: what it knew of that place may be old.
    const { spaceByTab, locations } = spaceLocations(sp, ps);
    const at = Object.fromEntries(sp.map((s, i) => [s.id, locations[i].key]));
    const placeByKey = new Map();
    for (const loc of locations) if (loc.cwd) placeByKey.set(loc.key, loc.machine);
    const keys = new Set(placeByKey.keys());
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const busy = {};
    for (const p of ps) {
      const space = spaceByTab.get(p.tab);
      if (!p.terminal || !space) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[space], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    const returned = new Set();
    for (const m of ms) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) returned.add(m.name);
      this.ready[m.name] = ready;
    }
    const active = window()?.active;
    for (const [key, machine] of placeByKey) {
      if (returned.has(machine)) due.add(key);
      if (active && (this.git[key] || this.unsure.has(key))
        && now - (this.checked[key] ?? 0) > FALLBACK) due.add(key);
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try {
        const known = await coreMachines();
        if (known) {
          this.machines = known;
          this.machinesLoaded = true;
          // Another version may have re-paired the machine while this store was inactive.
          let repaired = false;
          for (const machine of known) {
            if (machine.state !== "connected" || !Object.hasOwn(this.reconnecting, machine.name)) continue;
            if (this.reconnecting[machine.name].busy) continue;
            delete this.reconnecting[machine.name];
            repaired = true;
          }
          if (repaired) this.save("machines.reconnecting", this.reconnecting);
        }
      } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    this.save("machines.reconnecting", this.reconnecting);
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.save("machines.reconnecting", this.reconnecting);
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.save("machines.reconnecting", this.reconnecting);
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    openOverlay({ mod: "wb-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: w.id } });
  }

  orderingDue(now, ms) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => ms.some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered(sp, ms) {
    const { locations } = spaceLocations(sp, panes());
    const now = Date.now();
    const list = sp.map((w, i) => {
      const key = locations[i].key;
      if (!this.shown.has(w.id) && (key in this.git || now - (this.born[w.id] ??= now) > 1500))
        this.shown.add(w.id);
      return { w, i, g: this.git[key] ?? null };
    });
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const worktrees = new Map();
    for (const r of list) {
      if (!nested(r)) continue;
      if (!worktrees.has(r.g.repo)) worktrees.set(r.g.repo, []);
      worktrees.get(r.g.repo).push({ ...r, tree: true });
    }
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: false });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      for (const k of worktrees.get(r.g.repo) ?? []) out.push(k);
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, ms]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(now, ms)) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // A machine's state as the session rows and machine lines show it.
  machineState(m, ms, sp) {
    const repair = this.reconnecting[m];
    const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
    const connected = !m || machine?.state === "connected";
    const layout = ms.find(k => k.name === m)?.layout;
    return {
      machine, repair, connected,
      rebuilt: this.rebuilt(machine) || !!repair,
      login: machine?.state === "needs_login" ? `hc machine login ${m}` : null,
      word: (machine?.state ?? "asleep").replace(/_/g, " "),
      loading: layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || sp.some(s => (s.machine ?? null) === m && !this.shown.has(s.id)),
    };
  }

  // What a click on a machine that isn't connected does: a rebuilt one connects to the new
  // core, one that needs a login shows the login steps under `at` (a row's or line's id),
  // any other opens the machine settings.
  machineAction(m, s, at, cx) {
    if (s.rebuilt) return this.reconnect(s.machine, cx);
    if (s.login) {
      this.loginAt = this.loginAt === at ? null : at;
      return cx.notify();
    }
    run("app.settings", { section: "machines" });
  }

  // The machine beside a session's name: as hostLabel while connected; otherwise its state
  // after the name, in the "blocked" colour when a login or a reconnect is wanted, and a click
  // runs machineAction.
  hostChip(t, m, s, at) {
    const warn = s.machine?.keeps_running_after_logout === false ? div().id(`machine-logout-${at}`).flex_none().text_color(t.blocked)
      .tooltip("Agents stop when you disconnect. Click for the fix.")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠") : null;
    if (s.connected) return h_flex().flex_none().gap(4).items_center().when(Boolean(warn), el => el.child(warn)).child(hostLabel(t, m));
    const urgent = Boolean(s.login || s.rebuilt);
    const word = s.repair?.busy ? "connecting…" : s.repair?.error ? "connect failed" : s.rebuilt ? "rebuilt · Connect" : s.login ? "needs login" : s.word;
    const tip = s.repair?.error || (s.rebuilt ? `${m} was rebuilt or replaced. Click to connect to the new one.`
      : s.login ? `${m} needs a login. Click for the steps.` : `${m} is ${s.word}. Click for the machine settings.`);
    return h_flex().id(`machine-chip-${at}`).flex_none().max_w(150).gap(4).items_center().text_size(11).cursor_pointer()
      .text_color(urgent ? t.blocked : t.dim).hover(st => st.text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); this.machineAction(m, s, at, cx); })
      .when(Boolean(warn), el => el.child(warn))
      .child(svg("mods/workspace-chrome/server.svg").size(11).flex_none())
      .child(div().flex_none().child(m))
      .child(div().min_w(0).truncate().child(`· ${word}`));
  }

  // The login steps for a machine that needs one: the command and a Copy button.
  loginSteps(t, m, login) {
    return v_flex().px(8).pb(6).gap(3).flex_none()
      .child(div().text_size(11).text_color(t.blocked).child(`${m} needs a login: run`))
      .child(h_flex().gap(5).items_center()
        .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
        .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
          .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
          .child(this.copiedLogin === login ? "Copied" : "Copy")));
  }

  // A machine without a session row: its state, so it stays reachable while it loads, sleeps,
  // needs a login or was rebuilt. Null for a connected machine with no sessions.
  machineLine(t, m, s, collapsed, cx) {
    const at = `line-${m}`;
    if (s.connected && !s.loading) return null;
    if (collapsed) {
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome)
        .bg(s.connected ? t.ansi2 : s.login || s.rebuilt ? t.blocked : t.dim);
      return railCell(h_flex().id(`machine-${m}`).mt(4).w(RAIL_CELL).h(26).flex_none().justify_center().items_center()
        .rounded(6).text_color(t.dim).cursor_pointer().hover(st => st.bg(t.hover))
        .tooltip(s.loading ? `${m} · loading` : s.login ? `${m} needs a login: run ${s.login}. Click for the settings.` : `${m} · ${s.rebuilt ? "rebuilt" : s.word}`)
        .on_click((_e, cx) => s.login ? run("app.settings", { section: "machines" }) : this.machineAction(m, s, at, cx))
        .child(div().relative().flex_none().child(svg("mods/workspace-chrome/server.svg").size(13).flex_none()).child(badge)));
    }
    return v_flex().id(`machine-${m}`).flex_none()
      .child(h_flex().h(28).px(8).gap(8).items_center().text_size(11.5).text_color(t.dim)
        .child(s.connected ? hostLabel(t, m) : this.hostChip(t, m, s, at))
        .when(s.connected && s.loading, el => el.child(div().child("Loading…"))))
      .when(Boolean(s.login) && this.loginAt === at, el => el.child(this.loginSteps(t, m, s.login)));
  }

  // The session rows in the order spaces() gives (worktrees under their checkout), each with its
  // machine on it; then a line for each other machine that shows no row and isn't connected.
  listed(t, collapsed, sp, ms, colors, cx) {
    const rows = this.ordered(sp, ms);
    const fromIndex = this.pressed === null ? -1 : sp.findIndex(s => s.id === this.pressed);
    const terms = collapsed ? [] : terminals();
    const list = collapsed ? [] : projects();
    const states = new Map();
    const state = m => {
      if (!states.has(m)) states.set(m, this.machineState(m, ms, sp));
      return states.get(m);
    };
    const items = rows.map(r => {
      const fill = markFill(t, colors[r.w.id]);
      if (collapsed) return this.compact(r, t, fill);
      return this.row(r, t, fill, fromIndex, sp, terms, list, r.w.machine ? state(r.w.machine) : null, cx);
    });
    // The list scrolls by its direct children; the active row's place among them.
    this.activeAt = rows.findIndex(r => r.w.active);
    if (!rows.length && state(null).loading) {
      items.push(h_flex().id("machine-loading-local").h(28).flex_none().px(collapsed ? 0 : 8).items_center()
        .when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…"));
    }
    const shownOn = new Set(rows.map(r => r.w.machine ?? null));
    const remote = [...new Set([...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    for (const m of remote) {
      if (shownOn.has(m)) continue;
      const line = this.machineLine(t, m, state(m), collapsed, cx);
      if (line) items.push(line);
    }
    return items;
  }

  // Only what's unusual, beside the projects or folder: "herdr \u00b7 spike \u21912 \u21931".
  // The repo goes under its checkout or beside its projects (`tree`); the repo or branch goes when the
  // name already says it (a worktree is named after its branch), and master/main go: nearly
  // every space is on one. It takes only its own width, so the projects or folder beside it get
  // the rest of the line; when the line is full, both give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_initial()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).max_w(110).truncate().tooltip(where).child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().child(`\u2193${g.behind}`)));
  }

  // A session: its mark, name and agents' state; under the name its projects (else its folder),
  // the branch where unusual and its machine; under that its change's task bar.
  row({ w, i, g, tree }, t, fill, fromIndex, sp, terms, list, host, cx) {
    const on = w.active;
    const emoji = EMOJI.exec(w.name)?.[0];
    const letters = lettersOn();
    const mine = this.lookups.sessionProjects(w, list, terms, cx);
    const progress = this.lookups.progress(w, terms, cx);
    const popups = popupsOf(w, terms);
    // The lines under the name start where the name does.
    const indent = tree ? 44 : (letters ? 18 : 15) + 9;
    const where = mine.length
      // Projects that do not fit on one line wrap onto the next.
      ? h_flex().flex_1().min_w(0).flex_wrap().gap(6).items_center().children(mine.map((p) =>
        h_flex().min_w(0).gap(5).items_center()
          .child(projectMark(t, p, 16))
          .child(div().min_w(0).truncate().text_color(t.muted).child(p.name))))
      : div().flex_1().min_w(0).truncate().text_color(t.dim)
        .child(tildify(w.folder, this.lookups.home(w.machine, cx)));
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .py(6)
      .gap(4)
      .flex_none()
      .rounded(7)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        if (this.pressed === null) return;
        const source = sp.find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) showSession(w.id);
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree && letters, el => el.child(letterMark(w.name, fill, 18, 10.5)))
          .when(!tree && !letters, el => el.child(h_flex().w(15).flex_none().items_center().justify_center()
            .child(emoji ? div().text_size(13).child(emoji) : div().size(9).rounded(3).bg(fill))))
          .child(div().flex_1().min_w(SIDE_MIN).truncate().text_color(on ? t.foreground : t.muted).child(emoji && !tree ? w.name.slice(emoji.length).trimStart() : w.name))
          .child(this.summary(w, t)),
      )
      .child(
        h_flex()
          .min_w(0)
          .pl(indent)
          .gap(8)
          .items_center()
          .text_size(11.5)
          .child(where)
          .when(Boolean(g), (el) => el.child(this.gitTail(g, tree || mine.length > 0, w.name, t)))
          .when(Boolean(w.machine), (el) => el.child(this.hostChip(t, w.machine, host, w.id))),
      )
      .when(Boolean(host?.login) && this.loginAt === w.id, (el) => el.child(this.loginSteps(t, w.machine, host.login)))
      .when(Boolean(progress?.total), (el) => el.child(taskBar(t, `space-tasks-${w.id}`, progress).pl(indent)))
      .children(popups.map((p) => this.popupLine(t, w, p, indent)));
  }

  // A session's agents in one line: how many are in each state, most urgent first and in the
  // state's colour ("1 needs you · 2 working"), or "3 idle" when none is busy. Empty when the
  // session runs no agent.
  summary(w, t) {
    const tabs = new Set((w.tabs ?? []).map((c) => c.id));
    const counts = new Map();
    for (const a of agents()) {
      if (a.space !== w.id && !tabs.has(a.tab)) continue;
      const status = a.status === "done" ? "idle" : a.status;
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    const words = { blocked: "needs you", working: "working", idle: "idle" };
    const busy = ["blocked", "working"].filter((s) => counts.get(s));
    const shown = busy.length ? busy : counts.get("idle") ? ["idle"] : [];
    return h_flex().flex_none().gap(5).items_center().text_size(11)
      .children(shown.flatMap((s, i) => [
        ...(i ? [div().text_color(t.dim).child("·")] : []),
        div().text_color(t[s] ?? t.dim).child(`${counts.get(s)} ${words[s]}`),
      ]));
  }

  compact({ w }, t, fill) {
    const emoji = EMOJI.exec(w.name)?.[0];
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => showSession(w.id))
      .on_mouse_down("right", () => this.menu(w))
      .tooltip(w.name)
      // The same mark as the open list (the color dot a size up), so a folded space is still recognised.
      .child(lettersOn() ? letterMark(w.name, fill, 18, 10.5)
        : emoji ? div().text_size(14).child(emoji)
        : div().size(12).rounded(4).bg(fill).opacity(w.active ? 1 : 0.75))
      .child(div().absolute().right(2).text_size(10).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  rows(t, collapsed, sp, cx) {
    const ms = machines();
    const colors = { ...(shared("space.colors") ?? {}) };
    let changed = false;
    // Absent spaces can be on a machine whose layout has not loaded yet.
    if (sp.length && this.machinesLoaded && ms.length && ms.every(m => m.layout === "ready")
      && this.machines.every(m => m.state === "connected" && ms.some(slot => slot.name === m.name))) {
      const ids = new Set(sp.map(p => p.id));
      for (const id of Object.keys(colors)) {
        if (ids.has(id)) continue;
        delete colors[id];
        changed = true;
      }
    }
    const counts = new Map(PALETTE.map(([token]) => [token, 0]));
    for (const color of Object.values(colors)) if (counts.has(color)) counts.set(color, counts.get(color) + 1);
    for (const p of sp) {
      if (colors[p.id] || p.name === "~") continue;
      let color = DEFAULT_COLOR;
      for (const [token, count] of counts) if (count < counts.get(color)) color = token;
      colors[p.id] = color;
      counts.set(color, counts.get(color) + 1);
      changed = true;
    }
    if (changed) setShared("space.colors", colors);
    return this.listed(t, collapsed, sp, ms, colors, cx);
  }
}
