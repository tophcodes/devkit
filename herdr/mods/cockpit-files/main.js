// The file tree of the right panel's Files: the repository the project view picker shows for the
// shown space (repo-view.js), in the session's checkout there on its machine, with every file
// changed since the session's first write marked. The base is the repository's entry in the
// `herdr.bases` labels, the focused terminal's first, then any other terminal's. Before wb-side
// published the session's repositories, the tree follows the focused agent: its terminal's
// `herdr.folder` label (its own folder until the agent reports one) and its `herdr.bases`.
// `bare: true` drops the surface background, as herdr's panels do inside the right panel. A click on a file opens it in
// the session's helix pane (helix.js): the first one splits a pane running hx off the session's
// agent, later ones reuse it while hx runs there. A click on a deleted file opens `diff-view` from
// the base to the working copy. Works on jj and git repositories.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { agents, exec, focused, home, notify, openOverlay, panes, props, run, shared, spaces, terminals, theme, watchFolder } from "herdr";
import * as vcs from "./vcs.js";
import { anchorPane, handoffArgs, helixOf, openKeysArgs, startArgv } from "./helix.js";
import { baseOf, flatten } from "./tree.js";
import { REPO_VIEW, SESSION_REPOS, shownRepoOf } from "./repo-view.js";

const COLOR = { A: "ansi2", M: "ansi4", D: "ansi1", R: "ansi8" };
const ROW = 26;
// Remote repositories are read again this often (watchFolder covers this machine only), and
// every repository at the slower pace.
const REMOTE_EVERY = 5000, EVERY = 30000;

/** The focused agent as { address, machine, folder, bases, space }, or null without one. */
function focusedAgent() {
  const address = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
  if (!address) return null;
  const agent = agents().find((a) => a.address === address);
  const term = terminals().find((t) => t.address === address);
  const machine = spaces().find((s) => s.id === agent?.space)?.machine
    ?? (address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null);
  const folder = term?.labels?.["herdr.folder"] || panes().find((p) => p.terminal === address)?.cwd || null;
  return { address, machine, folder, bases: term?.labels?.["herdr.bases"] ?? null, space: agent?.space ?? null };
}

/** What the tree shows, in focusedAgent's shape: the project view's repository, else the focused
 *  agent. */
function target() {
  const space = spaces().find((s) => s.active), f = focused(), terms = terminals();
  const repo = shownRepoOf({ space, published: shared(SESSION_REPOS), picks: shared(REPO_VIEW), focused: f, terminals: terms, panes: panes() });
  if (!repo) return focusedAgent();
  const mine = terms.find((t) => t.address === f?.terminal)?.labels?.["herdr.bases"];
  const bases = [mine, ...terms.map((t) => t.labels?.["herdr.bases"])].filter(Boolean).join(":") || null;
  return { address: f?.terminal ?? null, machine: repo.machine, folder: repo.folder, bases, space: space.id, repo: true };
}

/** Opens `file` (absolute, on `machine`, null for this one) in the hx of the space `spaceId`
 *  and focuses it. Without a running hx it splits one off the space's agent, started in `folder`. */
async function openInHelix(spaceId, machine, folder, file) {
  const on = machine ?? null;
  const r = await exec("sh", handoffArgs(spaceId, file), { on });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot write the helix handoff file");
  const running = helixOf(terminals(), spaceId, on);
  if (running) {
    run("pane.focus", { terminal: running.address });
    const keys = await exec("hc", openKeysArgs(running.address), { on });
    if (keys.code !== 0) throw new Error(keys.stderr.trim() || "hc keys failed");
    return;
  }
  const space = spaces().find((s) => s.id === spaceId);
  const anchor = anchorPane(space, agents(), panes());
  if (!anchor) throw new Error("The session has no pane to open helix beside");
  run("pane.split", { direction: "right", pane: anchor.pane, argv: startArgv(spaceId, folder, file) });
  // The new terminal shows up once the core has answered and hx labelled it; wait up to three
  // seconds for it.
  for (let i = 0; i < 15; i++) {
    const started = helixOf(terminals(), spaceId, on);
    if (started) {
      run("pane.focus", { terminal: started.address });
      return;
    }
    await exec("sleep", ["0.2"]).catch(() => null);
  }
}

export default class CockpitFiles extends View {
  init(given, cx) {
    // A block can start with empty init props; props() holds the layout's.
    const p = given && Object.keys(given).length ? given : props();
    this.bare = p?.bare === true;
    this.key = null;
    this.reset(null);
    cx.timer.every(REMOTE_EVERY, (cx) => { if (this.repo && this.repo.on !== null) this.refresh(cx); });
    cx.timer.every(EVERY, (cx) => this.refresh(cx));
  }

  reset(agent) {
    this.agent = agent;
    this.repo = null;
    this.base = null;
    this.entries = new Map();
    this.open = new Set();
    this.changes = new Map();
    this.ignored = new Set();
    this.tree = null;
    this.error = null;
  }

  // Local repositories read again when a file changes outside .jj and .git.
  watch(repo, cx) {
    if (repo.on !== null) return;
    cx.spawn(async (cx) => {
      try {
        while (this.repo === repo) {
          const paths = await watchFolder(repo.root);
          if (this.repo !== repo) return;
          if (paths.some((p) => !/\/\.(jj|git)(\/|$)/.test(p.slice(repo.root.length)))) this.refresh(cx);
        }
      } catch { /* the folder went away; the next refresh detects the repository again */ }
    });
  }

  refresh(cx) {
    if (!this.agent?.folder) return;
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    const agent = this.agent;
    cx.spawn(async (cx) => {
      try {
        if (!this.repo) {
          const repo = await vcs.detect(agent.folder, agent.machine);
          if (this.agent !== agent) return;
          this.repo = repo;
          this.watch(repo, cx);
        }
        const repo = this.repo;
        const base = repo.kind ? baseOf(agent.bases, repo.root) : null;
        const changes = base ? await vcs.baseDiff(repo, base, null) : new Map();
        const ignored = repo.kind ? await vcs.ignored(repo) : new Set();
        const entries = new Map();
        for (const path of ["", ...this.open]) entries.set(path, await vcs.directory(repo, path).catch(() => []));
        if (this.agent !== agent || this.repo !== repo) return;
        Object.assign(this, { base, changes, ignored, entries, tree: null, error: null });
      } catch (e) {
        if (this.agent === agent) this.error = String(e?.message ?? e);
      } finally {
        this.loading = false;
        cx.notify();
        if (this.again) { this.again = false; this.refresh(cx); }
      }
    });
  }

  toggleFolder(path, cx) {
    this.tree = null;
    if (this.open.has(path)) {
      for (const p of [...this.open]) if (p === path || p.startsWith(`${path}/`)) this.open.delete(p);
    } else {
      this.open.add(path);
      const repo = this.repo;
      cx.spawn(async (cx) => {
        const entries = await vcs.directory(repo, path).catch(() => []);
        if (this.repo === repo) { this.entries.set(path, entries); this.tree = null; }
        cx.notify();
      });
    }
    cx.notify();
  }

  clickRow(path, cx) {
    const r = this.tree?.find((row) => row.path === path);
    if (!r) return;
    if (r.dir) return this.toggleFolder(path, cx);
    const repo = this.repo, name = repo.root.split("/").pop();
    if (r.kind === "D") {
      openOverlay({
        mod: "diff-view", kind: "dialog", width: 0.85, height: 0.85,
        props: { on: repo.on, root: repo.root, from: this.base, to: null, path, title: `${name}/${path}` },
      });
      return;
    }
    const space = this.space;
    if (!space) return;
    cx.spawn(async () => {
      try {
        await openInHelix(space, repo.on, repo.root, `${repo.root}/${path}`);
      } catch (e) {
        notify({ title: "Open in helix", body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  isIgnored(path, dir) {
    if (this.ignored.has(dir ? `${path}/` : path)) return true;
    for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) if (this.ignored.has(path.slice(0, i + 1))) return true;
    return false;
  }

  /** One tree row's element. Runs inside layout, so it registers no handlers (clickRow). */
  treeRow(r, t) {
    const { kind } = r;
    const color = kind ? t[COLOR[kind]] : this.isIgnored(r.path, r.dir) ? t.dim : t.foreground;
    // The id makes GPUI track the row's hover state; without it hover shows on the next repaint.
    return h_flex().id(`f-${r.path}`).h(ROW).flex_none().pl(8 + r.depth * 16).pr(10).gap(6).items_center().rounded(6)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .child(r.dir ? svg(`mods/files/chevron-${r.open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
      .child(svg(`mods/files/${r.dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(kind ? color : t.muted))
      .child(div().flex_1().min_w(0).truncate().text_color(color).when(kind === "D", (el) => el.line_through()).child(r.name))
      .when(Boolean(kind), (el) => el.child(div().flex_none().text_size(11).font_semibold().text_color(color).child(kind)));
  }

  status() {
    if (!this.agent) return "No agent in focus";
    if (!this.agent.folder) return this.agent.repo ? "No folder" : "The agent has not reported its folder yet";
    if (this.error) return this.error;
    if (!this.repo || (this.loading && !this.entries.size)) return "Loading…";
    return null;
  }

  render(cx) {
    const agent = target();
    this.space = agent?.space ?? null;
    const key = agent ? `${agent.machine ?? ""}\n${agent.folder ?? ""}` : null;
    if (key !== this.key) {
      this.key = key;
      this.reset(agent);
      if (this.loading) this.again = true;
      else this.refresh(cx);
    } else if (agent && agent.bases !== this.agent?.bases) {
      // The first write records a base: the marks start from there.
      this.agent = { ...this.agent, bases: agent.bases };
      this.refresh(cx);
    }
    const t = theme();
    const tree = this.tree ??= flatten({ entries: this.entries, open: this.open, changes: this.changes });
    const status = this.status();
    const where = (this.repo?.root ?? agent?.folder ?? "").replace(home(), "~");
    const changed = this.changes.size;
    const summary = !this.repo?.kind ? null : !this.base ? "no writes yet" : `${changed} changed`;
    return v_flex().id("cockpit-files").size_full().min_h(0).when(!this.bare, (el) => el.bg(t.surface)).text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().px(this.bare ? 14 : 12).gap(8).items_center().border_b(1).border_color(t.border).text_size(this.bare ? 12.5 : 12)
        .child(div().flex_none().font_medium().child("Files"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim)
          .child(agent?.machine ? `${agent.machine}:${where}` : where))
        .when(Boolean(summary), (el) => el.child(div().flex_none().text_color(changed ? t.accent : t.dim).child(summary))))
      .child(v_flex().flex_1().min_h(0).p(6)
        .child(div().flex_1().min_h(0).relative()
          .child(v_virtual_list("tree", tree.length, ROW, (i) => tree[i].path,
            (range) => tree.slice(range.start, range.end).map((r) => this.treeRow(r, t)))
            .size_full().on_item_click((path, cx) => this.clickRow(path, cx)))
          .child(Scrollbar.vertical("tree").viewport_from_layout().absolute().inset_0()))
        .when(Boolean(status) || !tree.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim)
          .child(status ?? "Empty folder"))));
  }
}
