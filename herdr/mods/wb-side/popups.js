// The popup terminals `pt` (packages/pt) starts, without the app: herdr-core terminals with a
// `pt.space` label, the id of the space they belong to on their machine, and a `pt.title`.
// Nothing here touches herdr, so it runs under `node` (popups.test.mjs).
import { localId, machineOf } from "./projects.js";

const live = (t) => t.state !== "finished" && Boolean(t.labels?.["pt.space"]);

/** A space's running popups as `{ address, title }`, in the order `terminals` lists them. */
export function popupsOf(space, terms) {
  const machine = space.machine ?? null, id = localId(space);
  return terms.filter((t) => live(t) && machineOf(t.address) === machine && t.labels["pt.space"] === id)
    .map((t) => ({ address: t.address, title: t.labels["pt.title"] || t.address }));
}

/** What the popups need opened: the shown space's popups not in `opened` (`due`), and `opened`
 *  without the addresses of popups that ended (`kept`). A popup opens once, when its space
 *  is shown; later it opens only on request. */
export function popupsToOpen(sp, terms, opened) {
  const running = new Set(terms.filter(live).map((t) => t.address));
  const kept = opened.filter((a) => running.has(a));
  const shown = sp.find((s) => s.active);
  const due = shown ? popupsOf(shown, terms).filter((p) => !kept.includes(p.address)) : [];
  return { due, kept };
}
