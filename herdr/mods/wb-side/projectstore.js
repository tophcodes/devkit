// The registered projects of every machine. Each machine lists the projects on it in its own
// `~/.config/herdr-workbench/projects.json` (projects.js STORE_SCRIPT); a window reads that file
// on this computer and on every connected machine and shows them as one list (projects.js
// `combine`) in shared `wb.projects`, which only this module writes. A machine that cannot be
// read keeps its last known projects there, marked `stale`.
//
// Every read and write runs in one queue. A write re-reads the file, applies its change to what
// the file holds now and writes the result only if the file still holds what was read;
// otherwise it starts over, at most TRIES times. So windows changing different projects keep
// each other's changes, and for one project the later change wins. A removal needs no marker
// because it removes from the fresh list.
import { exec, home, notify, setShared, watchFolder, window } from "herdr";
import { PROJECTS, projects } from "./lookups.js";
import {
  STORE_SCRIPT, applyChange, combine, fileEntry, nextOrder, orderAt, parseStore, sortProjects, splitLegacy, storeText,
} from "./projects.js";
import { coreMachines } from "./spaces.js";

// The lists are read again this often while the window is visible.
const POLL_MS = 20000;
const TRIES = 3;

let queue = Promise.resolve();
const enqueue = (task) => (queue = queue.then(task, task));

const where = (machine) => machine ?? "this computer";

// This computer's name (`uname -n`'s first label), which sorts its projects among the others'.
let localName = null;

async function readStore(machine) {
  const r = await exec("sh", ["-c", STORE_SCRIPT, "sh", "read"], { on: machine });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `reading exited with ${r.code}`);
  return parseStore(r.stdout);
}

// The file text a problem was last reported for, so a poll doesn't repeat it.
let reported = null;
function unreadable(machine, text) {
  if (reported === text) return;
  reported = text;
  notify({ title: "Couldn't read a project list", level: "error",
    body: `~/.config/herdr-workbench/projects.json on ${where(machine)} isn't a project list; it stays as it is until fixed.` });
}

// Applies `fn` to the entries of the file on `machine` and writes the result unless it is the
// same text. Returns the entries the file holds afterwards.
async function update(machine, fn) {
  for (let i = 0; i < TRIES; i++) {
    const store = await readStore(machine);
    if (store.found && !store.projects) throw new Error(`the file on ${where(machine)} isn't a project list`);
    const next = fn(store.found ? store.projects : []);
    const text = storeText(next);
    if (store.found ? text === store.text : !next.length) return next;
    const args = ["write", store.found ? "present" : "absent", store.found ? store.text : "", text];
    const r = await exec("sh", ["-c", STORE_SCRIPT, "sh", ...args], { on: machine });
    if (r.code === 0) return next;
    if (r.code !== 3) throw new Error((r.stderr || r.stdout).trim() || `writing exited with ${r.code}`);
  }
  throw new Error("another window kept changing the list");
}

// A file on this computer from before each machine kept its own lists other machines' projects
// with a `machine` field. Each reachable machine gets its entries (an id it already has stays as
// it is there), then this computer's file drops them and gains an order on every entry; entries
// of a machine out of reach stay until it can be written. Returns this computer's entries.
async function migrate(entries, reachable) {
  const { away, changed } = splitLegacy(entries);
  if (!changed) return entries;
  const moved = new Set();
  for (const [machine, list] of Object.entries(away)) {
    if (!reachable.has(machine)) continue;
    try {
      await update(machine, (now) => list.reduce((acc, e) => acc.some((p) => p.id === e.id) ? acc : [...acc, e], now));
      for (const e of list) moved.add(e.id);
    } catch {}
  }
  return update(null, (now) => {
    const s = splitLegacy(now);
    return [...s.local, ...Object.entries(s.away).flatMap(([machine, list]) =>
      list.filter((e) => !moved.has(e.id)).map((e) => ({ ...e, machine })))];
  });
}

// Every machine's projects, combined. A machine not connected, or whose file can't be read,
// contributes its projects from `wb.projects`, stale; one no longer listed contributes none.
async function readAll() {
  if (localName === null) {
    try {
      const r = await exec("uname", ["-n"], { on: null });
      if (r.code === 0) localName = r.stdout.trim().split(".")[0];
    } catch {}
  }
  let known = null;
  try { known = await coreMachines(); } catch {}
  const cached = projects();
  const names = known ? known.map((m) => m.name) : [...new Set(cached.map((p) => p.machine).filter(Boolean))];
  const reachable = new Set((known ?? []).filter((m) => m.state === "connected").map((m) => m.name));
  const stale = (machine) => ({ machine, stale: true, projects: cached.filter((p) => (p.machine ?? null) === machine) });
  const sources = [], leftover = [];
  await Promise.all([null, ...names].map(async (machine, i) => {
    if (machine !== null && !reachable.has(machine)) { sources[i] = stale(machine); return; }
    let store;
    try { store = await readStore(machine); } catch { sources[i] = stale(machine); return; }
    if (store.found && !store.projects) { unreadable(machine, store.text); sources[i] = stale(machine); return; }
    let entries = store.found ? store.projects : [];
    if (machine === null) {
      try { entries = await migrate(entries, reachable); } catch {}
      const s = splitLegacy(entries);
      entries = s.local;
      for (const [m, list] of Object.entries(s.away)) leftover.push({ machine: m, projects: list, stale: true });
    } else entries = entries.filter((p) => !p.machine);
    sources[i] = { machine, projects: entries };
  }));
  return combine([...sources, ...leftover], localName ?? "");
}

function show(list) {
  if (JSON.stringify(list) !== JSON.stringify(projects())) setShared(PROJECTS, list);
}

/** Reads every machine's projects into `wb.projects`. */
export function loadProjects() {
  return enqueue(async () => {
    try { show(await readAll()); } catch {}
  });
}

/** Changes a project, with machines as this window names them: `{ put: project }` adds or
 *  edits one (a new machine moves it: added to that machine's file, then removed from the old
 *  one's), `{ remove: id }` removes one, `{ move: id, to: id }` drops one on another's place
 *  (only the moved project's file changes). Shown at once, then written; a failed write shows
 *  an error notification and the next read restores what the files hold. */
export function changeProjects(change) {
  const list = projects();
  const writes = [];
  let shown;
  if (change.put) {
    const old = list.find((p) => p.id === change.put.id);
    const p = { ...change.put, order: change.put.order ?? old?.order ?? nextOrder(list) };
    shown = [...list.filter((x) => x.id !== p.id), p];
    writes.push([p.machine ?? null, { put: fileEntry(p) }]);
    if (old && (old.machine ?? null) !== (p.machine ?? null)) writes.push([old.machine ?? null, { remove: p.id }]);
  } else if (change.remove !== undefined) {
    const old = list.find((p) => p.id === change.remove);
    if (!old) return;
    shown = list.filter((p) => p.id !== old.id);
    writes.push([old.machine ?? null, { remove: old.id }]);
  } else if (change.move !== undefined) {
    const old = list.find((p) => p.id === change.move);
    const order = orderAt(list, change.move, change.to);
    if (!old || order === null) return;
    const p = { ...old, order };
    shown = list.map((x) => x.id === p.id ? p : x);
    writes.push([p.machine ?? null, { put: fileEntry(p) }]);
  } else return;
  show(sortProjects(shown, localName ?? ""));
  return enqueue(async () => {
    for (const [machine, op] of writes) {
      try {
        await update(machine, (now) => applyChange(now, op));
      } catch (e) {
        notify({ title: `Couldn't save the project list on ${where(machine)}`, body: String(e?.message ?? e), level: "error" });
        break;
      }
    }
    try { show(await readAll()); } catch {}
  });
}

/** Keeps `wb.projects` current for a view: reads now, every POLL_MS while the window is
 *  visible, and when this computer's project file changes. */
export function followProjects(cx) {
  loadProjects();
  cx.timer.every(POLL_MS, () => { if (window()?.visible) loadProjects(); });
  const dir = `${home()}/.config/herdr-workbench`;
  cx.spawn(async (cx) => {
    for (;;) {
      let paths = [];
      try { paths = await watchFolder(dir); } catch {}
      if (paths.length) loadProjects();
      else await cx.sleep(POLL_MS);
    }
  });
}
