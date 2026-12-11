// The file tree of the right panel's Files: the repository the project view picker shows for the
// shown space (repo-view.js), in the session's checkout there on its machine, with every file
// changed since the session's first write marked. The base is the repository's entry in the
// `herdr.bases` labels, the focused terminal's first, then any other terminal's. Before wb-side
// published the session's repositories, the tree follows the focused agent: its terminal's
// `herdr.folder` label (its own folder until the agent reports one) and its `herdr.bases`.
// `bare: true` drops the surface background, as herdr's panels do inside the right panel. A click on a file opens it in
// the session's helix tab (helix.js): the first one opens a tab running hx in the space, later
// ones reuse it while hx runs there. A Ctrl-click (Cmd-click on macOS) opens it in the session's
// helix pane instead: the first one splits a pane running hx off the session's agent, later ones
// reuse it. A click on a deleted file opens `diff-view` from the base to the working copy. Works
// on jj and git repositories.
//
// A right click opens the menu menu.js lays out, which this mod draws as a popup with props
// `{ menu: true, ... }`. For a file: Open in helix (the tab), Open in helix pane, Open in default
// app (a file on another machine
// through a copy link.js fetches into the cache), View diff (`diff-view`), View diff in helix (the
// file's diff from the base, written as a `.diff` file on the repository's machine and opened in
// the helix pane), Show in folder (this machine only), Copy path and Show on GitHub (the file at
// the newest commit of the checkout that is on `origin`, greyed out while no pushed commit holds
// it). For a folder: Show in folder and Copy path. system.js, github.js and patch.js are copies of
// session-artifacts', wb-side's and diff-view's files.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { agents, checking, closeOverlay, exec, focused, home, notify, openOverlay, panes, props, readTextFile, run, shared, spaces, terminals, theme, watchFolder } from "herdr";
import * as vcs from "./vcs.js";
import { OPEN_KEYS, TAB, anchorPane, buffersPath, diffPath, handoffArgs, helixOf, helixTab, sendKeyArgs, startArgv, tabNewArgs, writeDiffCommand } from "./helix.js";
import { githubTarget, menuHeight, menuItems, parseRef, refArgs } from "./menu.js";
import { REMOTE_SCRIPT, githubUrl } from "./github.js";
import { openCommand, revealCommands } from "./system.js";
import { command as diffCommand } from "./patch.js";
import { localPath } from "./link.js";
import { baseOf, flatten } from "./tree.js";
import { REPO_VIEW, SESSION_REPOS, shownRepoOf } from "./repo-view.js";

const MOD = "cockpit-files";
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

const queues = new Map();

/** Runs `job` after the jobs queued under `key` before it, so a second click waits until the hx
 *  the first one starts runs, and reuses it. */
function queued(key, job) {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => null).then(job);
  queues.set(key, next);
  return next;
}

/** Waits up to `ms` for `find()` (sync or async) to return something, asking every 25 ms on
 *  the task's timer. Null when it did not. */
async function waitFor(cx, find, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const found = await find();
    if (found || Date.now() > end) return found ?? null;
    await new Promise((resolve) => cx.timer.after(25, () => resolve()));
  }
}

/** Presses `keys` in the terminal at `address`. */
const press = (address, keys) => { for (const args of sendKeyArgs(address, keys)) run("terminal.send_key", args); };

/** The file the hx shows according to the buffers file at `path` on `on`, null without one. */
async function currentIn(path, on) {
  try {
    return JSON.parse(await readTextFile(path, { on })).current ?? null;
  } catch {
    return null;
  }
}

// The helix tab per space that this window started and saw ready, as `{ address, tab, at }`.
// herdr lists a new terminal some 400 ms and reports its foreground program some 500 ms after hx
// runs, so for the first two seconds this one counts as the space's running hx.
const started = new Map();
const TRUST_STARTED = 2000;

/** The space's helix tab as helixTab gives it; while that does not know yet, the one this window
 *  has just started. */
function currentTab(spaceId, on) {
  const tab = helixTab(terminals(), panes(), spaceId, on);
  const mine = started.get(spaceId);
  if (!mine || Date.now() - mine.at > TRUST_STARTED) return tab;
  if (tab) return mine.address === tab.address ? { ...tab, running: true } : tab;
  return panes().some((p) => p.terminal === mine.address) ? { ...mine, running: true } : null;
}

/** Opens `file` (absolute, on `machine`, null for this one) in the helix tab of the space
 *  `spaceId` and shows it. Without one it opens a tab running hx, started in `folder`; a tab whose
 *  hx has exited is closed and replaced. `cx`: the calling task's. */
const openInHelixTab = (spaceId, machine, folder, file, cx) =>
  queued(`tab\n${spaceId}`, () => openInHelixTabNow(spaceId, machine, folder, file, cx));

async function openInHelixTabNow(spaceId, machine, folder, file, cx) {
  const on = machine ?? null;
  const tab = currentTab(spaceId, on);
  if (tab?.running) {
    run("tab.select", { id: tab.tab });
    run("pane.focus", { terminal: tab.address });
    const r = await exec("sh", handoffArgs(spaceId, file, TAB), { on });
    if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot write the helix handoff file");
    // hx reads the handoff file when the keys arrive, after this returns: the next queued open
    // rewrites that file only once hx shows this one. An hx that has just started may drop keys
    // that arrive before it reads the terminal, so they go again until it does, for a second.
    for (let i = 0; i < 10; i++) {
      press(tab.address, OPEN_KEYS);
      if (await waitFor(cx, async () => (await currentIn(buffersPath(spaceId), on)) === file, 100)) return;
    }
    return;
  }
  if (tab) run("tab.close", { id: tab.tab });
  // A new hx gets the file as its argument. It is ready for keys once it wrote its buffers file
  // into the handoff folder, so that folder has to exist and the file a previous hx left goes.
  const buffers = buffersPath(spaceId);
  await exec("sh", ["-c", 'mkdir -p "$(dirname "$1")" && rm -f "$1"', "wb-helix", buffers], { on }).catch(() => null);
  started.delete(spaceId);
  const before = focused()?.tab ?? null;
  run("tab.new", tabNewArgs(spaceId, folder, file));
  // The new tab takes the focus, so its terminal is the focused one until herdr lists it.
  const ready = await waitFor(cx, async () => {
    if (!(await readTextFile(buffers, { on }).catch(() => null))) return null;
    const f = focused();
    return helixTab(terminals(), panes(), spaceId, on)
      ?? (f?.terminal && f.space === spaceId && f.tab !== before ? { address: f.terminal, tab: f.tab } : null);
  });
  if (ready) started.set(spaceId, { address: ready.address, tab: ready.tab, at: Date.now() });
}

/** Opens `file` (absolute, on `machine`, null for this one) in the helix pane of the space
 *  `spaceId` and focuses it. Without a running hx it splits one off the space's agent, started in
 *  `folder`. */
const openInHelixPane = (spaceId, machine, folder, file, cx) =>
  queued(`pane\n${spaceId}`, () => openInHelixPaneNow(spaceId, machine, folder, file, cx));

async function openInHelixPaneNow(spaceId, machine, folder, file, cx) {
  const on = machine ?? null;
  const r = await exec("sh", handoffArgs(spaceId, file), { on });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot write the helix handoff file");
  const running = helixOf(terminals(), spaceId, on);
  if (running) {
    run("pane.focus", { terminal: running.address });
    press(running.address, OPEN_KEYS);
    return;
  }
  const space = spaces().find((s) => s.id === spaceId);
  const anchor = anchorPane(space, agents(), panes());
  if (!anchor) throw new Error("The session has no pane to open helix beside");
  run("pane.split", { direction: "right", pane: anchor.pane, argv: startArgv(spaceId, folder, file) });
  const ready = await waitFor(cx, () => helixOf(terminals(), spaceId, on));
  if (ready) run("pane.focus", { terminal: ready.address });
}

let mac = null;

/** Whether this machine runs macOS. */
async function onMac() {
  if (mac === null) mac = (await exec("uname", ["-s"])).stdout.trim() === "Darwin";
  return mac;
}

/** Runs `[command, ...args]` on this machine; throws when it exits non-zero. */
async function runHere([command, ...args]) {
  const r = await exec(command, args, { timeout: 10000 });
  if (r.code !== 0) throw new Error(`${command}: ${r.stderr.trim() || `exit ${r.code}`}`);
}

/** Shows a file or folder of this machine in the file manager through the first command of
 *  revealCommands that succeeds. */
async function reveal(path) {
  const commands = revealCommands(await onMac(), path);
  for (const [i, command] of commands.entries()) {
    try {
      await runHere(command);
      return;
    } catch (e) {
      if (i === commands.length - 1) throw e;
    }
  }
}

/** Opens diff-view on one file's changes from `base` to the working copy. */
function openDiff(on, root, base, path) {
  openOverlay({
    mod: "diff-view", kind: "dialog", width: 0.85, height: 0.85,
    props: { on, root, from: base, to: null, path, title: `${root.split("/").pop()}/${path}` },
  });
}

/** Where Show on GitHub leads for a file: githubTarget's result for the repository's `origin`. */
async function githubOf(on, root, path) {
  const [remote, ref] = await Promise.all([
    exec("sh", ["-c", REMOTE_SCRIPT, "sh", root], { on }),
    exec("sh", refArgs(root, path), { on }),
  ]);
  return githubTarget(githubUrl(remote.stdout), ref.code === 0 ? parseRef(ref.stdout) : null, path);
}

export default class CockpitFiles extends View {
  init(given, cx) {
    // A block can start with empty init props; props() holds the layout's.
    const p = given && Object.keys(given).length ? given : props();
    if (p?.menu) {
      this.menu = p;
      this.github = undefined;
      if (!p.dir && !checking()) {
        cx.spawn(async (cx) => {
          this.github = await githubOf(p.on, p.root, p.path).catch((e) => ({ reason: String(e?.message ?? e) }));
          cx.notify();
        });
      }
      return;
    }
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
    const repo = this.repo;
    if (r.kind === "D") return openDiff(repo.on, repo.root, this.base, path);
    const space = this.space;
    if (!space) return;
    const open = this.ctrlClick ? openInHelixPane : openInHelixTab;
    cx.spawn(async (cx) => {
      try {
        await open(space, repo.on, repo.root, `${repo.root}/${path}`, cx);
      } catch (e) {
        notify({ title: "Open in helix", body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  openMenu(path) {
    const r = this.tree?.find((row) => row.path === path);
    if (!r || !this.space || !this.repo) return;
    const items = menuItems({ dir: r.dir, kind: r.kind, machine: this.repo.on, github: null });
    openOverlay({
      mod: MOD, kind: "popup", at: "pointer", width: 220, height: menuHeight(items),
      props: { menu: true, space: this.space, on: this.repo.on, root: this.repo.root, base: this.base, path, dir: r.dir, kind: r.kind },
    });
  }

  // Runs a menu entry. The popup stays until the entry is done: closing it first would cancel a
  // remote copy.
  async act(id, cx) {
    const { space, on, root, base, path, overlay } = this.menu;
    const file = path ? `${root}/${path}` : root;
    try {
      if (id === "open-helix") await openInHelixTab(space, on, root, file, cx);
      else if (id === "open-helix-pane") await openInHelixPane(space, on, root, file, cx);
      else if (id === "open-default") await runHere(openCommand(await onMac(), await localPath(on, file)));
      else if (id === "diff") openDiff(on, root, base, path);
      else if (id === "diff-helix") {
        const stamp = Date.now();
        const c = writeDiffCommand(space, path, stamp, diffCommand({ root, from: base, to: null, path }));
        const r = await exec(c.cmd, c.args, { on, timeout: 60000 });
        if (r.code !== 0) throw new Error((r.stderr || `exit ${r.code}`).trim().split("\n")[0]);
        await openInHelixPane(space, on, root, diffPath(space, path, stamp), cx);
      } else if (id === "show") await reveal(file);
      else if (id === "copy-path") {
        cx.write_to_clipboard(file);
        notify({ title: "Copied", body: file, level: "success", timeout: 2000 });
      } else if (id === "github" && this.github?.url) await runHere(openCommand(await onMac(), this.github.url));
    } catch (e) {
      notify({ title: "Files", body: String(e?.message ?? e), level: "error" });
    }
    closeOverlay(overlay);
  }

  renderMenu(t) {
    const { dir, kind, on } = this.menu;
    const items = menuItems({ dir, kind, machine: on, github: this.github });
    return v_flex().id("menu").size_full().p(6).gap(2).text_size(13).text_color(t.foreground)
      .children(items.map((it, i) => {
        if (it.separator) return div().id(`sep-${i}`).flex_none().mx(7).my(4).h(1).bg(t.border);
        const el = div().id(it.id).h(30).flex_none().px(10).flex().items_center().rounded(6).child(it.label);
        if (it.disabled) return el.text_color(t.dim).tooltip(it.tooltip);
        return el.cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => cx.spawn(async (cx) => this.act(it.id, cx)));
      }));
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
    if (this.menu) return this.renderMenu(theme());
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
        // The list reports clicks without modifiers: the press before a click tells a Ctrl-click.
        .child(div().id("tree-area").flex_1().min_h(0).relative()
          .on_mouse_down("left", (e) => { this.ctrlClick = Boolean(e.modifiers?.control || e.modifiers?.platform); })
          .child(v_virtual_list("tree", tree.length, ROW, (i) => tree[i].path,
            (range) => tree.slice(range.start, range.end).map((r) => this.treeRow(r, t)))
            .size_full().on_item_click((path, cx) => this.clickRow(path, cx))
            .on_item_secondary_click((path) => this.openMenu(path)))
          .child(Scrollbar.vertical("tree").viewport_from_layout().absolute().inset_0()))
        .when(Boolean(status) || !tree.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim)
          .child(status ?? "Empty folder"))));
  }
}
