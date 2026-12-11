// Opening a file in a session's helix (helix.js): the tab, or the pane split off the session's
// agent. Each open waits for the one before it in the same space and place, so a second click
// reuses the hx the first one starts. session-artifacts holds a copy of this file.
import { agents, exec, focused, panes, readTextFile, run, spaces, terminals } from "herdr";
import { OPEN_KEYS, TAB, anchorPane, buffersPath, handoffArgs, helixOf, helixTab, sendKeyArgs, startArgv, tabNewArgs } from "./helix.js";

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
export const openInHelixTab = (spaceId, machine, folder, file, cx) =>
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
export const openInHelixPane = (spaceId, machine, folder, file, cx) =>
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
