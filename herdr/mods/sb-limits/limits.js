// Which `claude.limits` label the limits segment shows. No herdr imports, so it runs under
// `node` (limits.test.mjs).
//
// claude-statusline sets the label to compact JSON:
//   {"five_hour":{"used_percentage":40,"resets_at":1796993400},"seven_day":{...}}
// where either window may be null. Labels carry no time, so the mod stamps each value when it
// sees it: a value that changed while the mod watched gets the time of the change (`exact`), a
// value first seen gets the time it was first seen (an upper bound on its age).

import { num } from "./format.js";

export const LABEL = "claude.limits";

const win = (w) => {
  const used = num(w?.used_percentage);
  return used == null ? null : { used, resetsAt: num(w.resets_at) };
};

/** The label's text as { fiveHour, sevenDay } (each { used, resetsAt } or null), or null. */
export function parseLimits(raw) {
  let j;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const out = { fiveHour: win(j.five_hour), sevenDay: win(j.seven_day) };
  return out.fiveHour || out.sevenDay ? out : null;
}

/**
 * Updates `seen` (address -> { raw, at, exact }) from `terminals()` at `now`, and drops
 * terminals that no longer carry the label.
 */
export function observe(seen, terminals, now) {
  const live = new Set();
  for (const t of terminals ?? []) {
    const raw = t?.labels?.[LABEL];
    if (typeof raw !== "string" || !t.address) continue;
    live.add(t.address);
    const old = seen.get(t.address);
    if (!old) seen.set(t.address, { raw, at: now, exact: false });
    else if (old.raw !== raw) seen.set(t.address, { raw, at: now, exact: true });
  }
  for (const k of [...seen.keys()]) if (!live.has(k)) seen.delete(k);
}

// Within one account the limits only grow until a window resets, so a later reset time, then a
// higher use, is the newer value. This decides between values seen at the same moment.
function byContent(a, b) {
  const keys = [(l) => l.fiveHour?.resetsAt, (l) => l.fiveHour?.used, (l) => l.sevenDay?.resetsAt, (l) => l.sevenDay?.used];
  for (const k of keys) {
    const d = (k(b) ?? -1) - (k(a) ?? -1);
    if (d) return d;
  }
  return 0;
}

/**
 * The newest readable value in `seen`: { address, at, exact, limits }, or null when no terminal
 * carries one. Newest by the time the mod saw it change; values seen at the same moment (all of
 * them when the mod starts) by content.
 */
export function newest(seen) {
  const all = [];
  for (const [address, s] of seen) {
    const limits = parseLimits(s.raw);
    if (limits) all.push({ address, at: s.at, exact: s.exact, limits });
  }
  all.sort((a, b) => b.at - a.at || byContent(a.limits, b.limits));
  return all[0] ?? null;
}
