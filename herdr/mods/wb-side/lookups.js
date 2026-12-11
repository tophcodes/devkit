// What the sessions and projects lists ask of the machines, cached per copy: a folder's
// repository, a change's task count and a project's GitHub page, each one `exec` on the
// folder's machine. A value is read once; a failed read (a machine away) is tried again after
// RETRY_MS on the next render that asks for it.
import { appHome, checking, exec, setShared, shared, spaces, terminals } from "herdr";
import { REMOTE_SCRIPT, ROOT_SCRIPT, countTasks, githubUrl, iconNames, matchProjects, parseRoot, repoKey, sessionChange, sessionFolders, tasksPath, workingRepos } from "./projects.js";
import { SESSION_REPOS } from "./repo-view.js";

// Reads running at once: a machine's core runs at most 16 execs.
const AT_ONCE = 6;
const RETRY_MS = 60000;

/** The registered projects, in the person's order (shared `wb.projects`). */
export const PROJECTS = "wb.projects";
export function projects() {
  const list = shared(PROJECTS);
  return Array.isArray(list) ? list.filter((p) => p && typeof p.id === "string") : [];
}

// The shipped icon names: null until first asked for, then read once per load of the mod.
let icons = null;

/** The program icons herdr ships (`icons/<name>.svg` in its app folder), by name: one `ls` on
 *  this computer the first time they are asked for. Empty until it answers, and after a failed
 *  read until the mod reloads. */
export function shippedIcons(cx) {
  if (icons) return icons.names;
  const mine = icons = { names: [] };
  if (checking()) return mine.names;
  cx.spawn(async (cx) => {
    try {
      const r = await exec("ls", [`${appHome()}/icons`], { on: null });
      if (r.code === 0) mine.names = iconNames(r.stdout);
    } catch {}
    cx.notify();
  });
  return mine.names;
}

class Cache {
  constructor() {
    this.values = new Map(); // key -> value; undefined while it is read
    this.failed = new Map(); // key -> when its read failed
    this.queue = [];
    this.running = 0;
  }

  /** The value for `key`, or undefined until `load()` answers (`cx.notify()` redraws then). */
  get(key, load, cx) {
    const failedAt = this.failed.get(key);
    if (failedAt !== undefined && Date.now() - failedAt > RETRY_MS) {
      this.failed.delete(key);
      this.values.delete(key);
    }
    if (this.values.has(key)) return this.values.get(key);
    this.values.set(key, undefined);
    if (checking()) return undefined;
    this.queue.push([key, load]);
    this.pump(cx);
    return undefined;
  }

  pump(cx) {
    while (this.running < AT_ONCE && this.queue.length) {
      const [key, load] = this.queue.shift();
      this.running++;
      cx.spawn(async (cx) => {
        try {
          this.values.set(key, await load());
        } catch {
          this.values.set(key, null);
          this.failed.set(key, Date.now());
        }
        this.running--;
        this.pump(cx);
        cx.notify();
      });
    }
  }
}

export class Lookups {
  constructor() {
    this.roots = new Cache(); // [machine, folder] -> { home, root }
    this.tasks = new Cache(); // [machine, folder, change] -> { done, total } | null
    this.remotes = new Cache(); // [machine, folder] -> GitHub page | null
  }

  /** `{ home, root }` of a folder on a machine, undefined while it is read. */
  root(machine, folder, cx) {
    const on = machine ?? null;
    return this.roots.get(JSON.stringify([on, folder ?? ""]), async () => {
      const r = await exec("sh", ["-c", ROOT_SCRIPT, "sh", folder ?? ""], { on });
      return parseRoot(r.stdout);
    }, cx);
  }

  /** A project's repository folder, null when it is none, undefined while it is read. */
  projectRoot(p, cx) {
    return this.root(p.machine, p.folder, cx)?.root;
  }

  /** The projects a session works in: those whose repository one of its folders is in. */
  sessionProjects(space, list, terms, cx) {
    if (!list.length) return [];
    const machine = space.machine ?? null;
    const keys = [];
    for (const folder of sessionFolders(space, terms)) {
      const root = this.root(machine, folder, cx)?.root;
      if (root) keys.push(repoKey(machine, root));
    }
    return matchProjects(list, keys, (p) => this.projectRoot(p, cx));
  }

  /** The repositories a session works in, as projects.js `workingRepos` lists them. */
  workingRepos(space, list, terms, cx) {
    const machine = space.machine ?? null;
    const resolved = sessionFolders(space, terms).map((f) => this.root(machine, f, cx));
    return workingRepos(machine, resolved, list, (p) => this.projectRoot(p, cx), this.home(machine, cx));
  }

  /** Writes every space's repositories into the shared `wb-side.sessionProjects`
   *  (repo-view.js), only when they differ from what this copy wrote last. */
  publish(all, list, terms, cx) {
    if (checking()) return;
    const value = Object.fromEntries(all.map((s) => [s.id, this.workingRepos(s, list, terms, cx)]));
    const text = JSON.stringify(value);
    if (text === this.published) return;
    this.published = text;
    setShared(SESSION_REPOS, value);
  }

  /** The home folder of a machine, as its last read reported it, or "" until one answers. */
  home(machine, cx) {
    return this.root(machine, "", cx)?.home ?? "";
  }

  /** `{ change, done, total }` of the session's OpenSpec change; null without a change or
   *  while its tasks.md is read or missing. Read once per change label. */
  progress(space, terms, cx) {
    const c = sessionChange(space, terms);
    if (!c) return null;
    const counts = this.tasks.get(JSON.stringify([c.machine, c.folder, c.change]), async () => {
      const r = await exec("cat", [tasksPath(c.change)], { cwd: c.folder || undefined, on: c.machine });
      return r.code === 0 ? countTasks(r.stdout) : null;
    }, cx);
    return counts ? { change: c.change, ...counts } : null;
  }

  /** A project's GitHub page, null when its remote is elsewhere or missing. */
  github(p, cx) {
    const on = p.machine ?? null;
    return this.remotes.get(JSON.stringify([on, p.folder ?? ""]), async () => {
      const r = await exec("sh", ["-c", REMOTE_SCRIPT, "sh", p.folder ?? ""], { on });
      return githubUrl(r.stdout);
    }, cx) ?? null;
  }

  /** Project id -> the number of sessions working in it. */
  sessionCounts(list, cx) {
    const counts = new Map(list.map((p) => [p.id, 0]));
    const terms = terminals();
    for (const s of spaces()) {
      for (const p of this.sessionProjects(s, list, terms, cx)) counts.set(p.id, counts.get(p.id) + 1);
    }
    return counts;
  }
}
