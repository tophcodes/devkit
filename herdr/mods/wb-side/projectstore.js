// The registered projects, shared by every herdr-app window through one file on the projects'
// home: `~/.config/herdr-workbench/projects.json` on the machine shared `wb.projectsHome`
// names (null: this computer). The file names machines as the home sees them; projects.js
// `toWindow`/`toFile` translate. Shared `wb.projects` holds this window's translated copy, and
// only this module writes it.
//
// Every read and write runs in one queue. A change (projects.js `applyChange`) re-reads the
// file, applies itself to what the file holds now and writes the result only if the file still
// holds what was read; otherwise it starts over, at most TRIES times. So two windows changing
// different projects keep both changes, and for one project the later change wins; a removal
// needs no marker because it removes from the fresh list. Without a file the window's own list
// is the starting point, which moves an existing list into a new home.
import { exec, home, notify, setShared, shared, watchFolder, window } from "herdr";
import { PROJECTS, projects } from "./lookups.js";
import { STORE_SCRIPT, applyChange, parseStore, selfName, storeText, toFile, toWindow } from "./projects.js";

/** Shared: the machine the project file lives on, as this window names it; null for this one. */
export const PROJECTS_HOME = "wb.projectsHome";
export function projectsHome() {
  const name = shared(PROJECTS_HOME);
  return typeof name === "string" && name ? name : null;
}

// The list is read again this often while the window is visible.
const POLL_MS = 20000;
const TRIES = 3;

let queue = Promise.resolve();
const enqueue = (task) => (queue = queue.then(task, task));

// home -> the name that home gives this computer; asked once per home and load of the mod.
const selves = new Map();
async function selfAt(home) {
  if (home === null) return null;
  if (!selves.has(home)) {
    const [uname, ls] = await Promise.all([exec("uname", ["-n"], { on: null }),
      exec("hc", ["machine", "ls", "--json"], { on: home }).catch(() => null)]);
    if (uname.code !== 0) throw new Error("uname -n failed");
    selves.set(home, selfName(ls?.code === 0 ? ls.stdout : "", uname.stdout));
  }
  return selves.get(home);
}

async function readStore(home) {
  const r = await exec("sh", ["-c", STORE_SCRIPT, "sh", "read"], { on: home });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `reading exited with ${r.code}`);
  return parseStore(r.stdout);
}

// The file's text a problem was last reported for, so a poll doesn't repeat it.
let reported = null;
function unreadable(home, text) {
  if (reported === text) return;
  reported = text;
  notify({ title: "Couldn't read the project list", level: "error",
    body: `~/.config/herdr-workbench/projects.json on ${home ?? "this computer"} isn't a project list; it stays as it is until fixed.` });
}

function show(list) {
  if (JSON.stringify(list) !== JSON.stringify(projects())) setShared(PROJECTS, list);
}

// Reads the file on `home` and writes `change` into it (null: only creates a missing file).
// Without a file, `local` (this window's list before the change) is the starting point.
// Returns the file's list in window terms, or null when there is nothing to show.
async function sync(home, change, local) {
  const self = await selfAt(home);
  for (let i = 0; i < TRIES; i++) {
    const store = await readStore(home);
    if (store.found && !store.projects) { unreadable(home, store.text); return null; }
    if (store.found && !change) return toWindow(store.projects, home, self);
    const base = store.found ? store.projects : toFile(local, home, self);
    if (!store.found && !change && !base.length) return null;
    const next = applyChange(base, change?.put ? { put: toFile([change.put], home, self)[0] } : change);
    const args = ["write", store.found ? "present" : "absent", store.found ? store.text : "", storeText(next)];
    const r = await exec("sh", ["-c", STORE_SCRIPT, "sh", ...args], { on: home });
    if (r.code === 0) return toWindow(next, home, self);
    if (r.code !== 3) throw new Error((r.stderr || r.stdout).trim() || `writing exited with ${r.code}`);
  }
  throw new Error("another window kept changing the list");
}

/** Reads the project list from its home into `wb.projects`; creates the file from this
 *  window's list when the home has none. A home out of reach keeps the list shown. */
export function loadProjects() {
  const home = projectsHome(), local = projects();
  return enqueue(async () => {
    try {
      const list = await sync(home, null, local);
      if (list && projectsHome() === home) show(list);
    } catch {}
  });
}

/** Changes the project list (projects.js `applyChange`, with machines as this window names
 *  them): shown at once, then written to the home. A failed write shows an error notification
 *  and the next read restores the file's list. */
export function changeProjects(change) {
  const home = projectsHome(), local = projects();
  show(applyChange(local, change));
  return enqueue(async () => {
    try {
      const list = await sync(home, change, local);
      if (list && projectsHome() === home) show(list);
    } catch (e) {
      notify({ title: `Couldn't save the project list on ${home ?? "this computer"}`, body: String(e?.message ?? e), level: "error" });
    }
  });
}

/** Moves the project list's home to `machine` (null: this computer) and reads it from there. */
export function setProjectsHome(machine) {
  setShared(PROJECTS_HOME, machine ?? null);
  loadProjects();
}

/** Keeps `wb.projects` current for a view: reads now, every POLL_MS while the window is
 *  visible, and on a change to the file's folder while the home is this computer. */
export function followProjects(cx) {
  loadProjects();
  cx.timer.every(POLL_MS, () => { if (window()?.visible) loadProjects(); });
  const dir = `${home()}/.config/herdr-workbench`;
  cx.spawn(async (cx) => {
    for (;;) {
      if (projectsHome() !== null) { await cx.sleep(POLL_MS); continue; }
      let paths = [];
      try { paths = await watchFolder(dir); } catch {}
      if (paths.length) loadProjects();
      else await cx.sleep(POLL_MS);
    }
  });
}
