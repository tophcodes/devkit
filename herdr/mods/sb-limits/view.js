// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Anton Nozikov
// Modified from lib/view.js of the usage-limits mod
// (https://github.com/nozikov/herdr-usage-limits): its bar and card models, reduced to the one
// Claude account the `claude.limits` label reports.
//
// What the bar and the popup draw, from the value `newest` (limits.js) picks. Times are Unix
// seconds. No herdr imports, so it runs under `node` (view.test.mjs).

import { timeLeft, level, pace, ago } from "./time.js";

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;
// A value the mod saw change longer ago than this is drawn dimmed.
const STALE_AFTER_S = 15 * 60;
const NO_READING = "—";

// PERCENT, the percent alone, is this bar's last step: its block is narrower than the
// usage-limits bar, whose narrowest form is BRIEF.
export const DENSITY = { FULL: 0, NO_BARS: 1, NO_LABELS: 2, BRIEF: 3, PERCENT: 4 };

const fillOf = (percent) => Math.min(1, Math.max(0, percent / 100));
const passed = (w, now) => w.resetsAt != null && w.resetsAt <= now;

const asWindow = (id, short, long, w, durationSec) => (w
  ? [{ id, short, long, percent: Math.round(w.used), resetsAt: w.resetsAt == null ? null : Math.floor(w.resetsAt), durationSec }]
  : []);

/** The windows of a parsed label ({ fiveHour, sevenDay }), in bar order. */
export function windowsOf(limits) {
  return [
    ...asWindow("session", "5h", "5-hour", limits?.fiveHour, 5 * HOUR),
    ...asWindow("weekly_all", "wk", "Weekly", limits?.sevenDay, WEEK),
  ];
}

/** One window on the bar: { id, short, text, brief, percent, level, fill, tick, expired }. */
export function segmentView(w, now) {
  if (passed(w, now)) {
    return { id: w.id, short: w.short, text: NO_READING, brief: NO_READING, percent: NO_READING, level: "ok", fill: 0, tick: null, expired: true };
  }
  const lv = level(w.percent);
  const timeToReset = w.resetsAt != null ? ` · ${timeLeft(w.resetsAt - now)}` : "";
  const brief = `${w.percent}%${lv !== "ok" ? timeToReset : ""}`;
  return { id: w.id, short: w.short, text: brief, brief, percent: `${w.percent}%`, level: lv, fill: fillOf(w.percent), tick: pace(w, now)?.elapsed ?? null, expired: false };
}

const VERDICT = { "on pace": "you're on pace", ahead: "you're using it up too fast", under: "you have room to spare" };

function tickHint(percent, p) {
  if (!p) return null;
  return `Tick: ${Math.round(p.elapsed * 100)}% of the time has passed.\nYou've used ${percent}%, so ${VERDICT[p.verdict]}.`;
}

/** One window in the popup: { id, long, percent, level, fill, tick, hint, left, detail }. */
export function cardRow(w, now) {
  if (passed(w, now)) {
    return { id: w.id, long: w.long, percent: NO_READING, level: "ok", fill: 0, tick: null, hint: null, left: "", detail: "reset, waiting for a new reading" };
  }
  const p = pace(w, now);
  return {
    id: w.id,
    long: w.long,
    percent: `${w.percent}%`,
    level: level(w.percent),
    fill: fillOf(w.percent),
    tick: p?.elapsed ?? null,
    hint: tickHint(w.percent, p),
    left: w.resetsAt != null ? timeLeft(w.resetsAt - now) : "",
    detail: "",
  };
}

const seenAt = (cur) => Math.floor(cur.at / 1000);

/** The bar: { empty, dim, segments }. `cur` is `newest(seen)`, `now` Unix seconds. */
export function barModel(cur, now) {
  if (!cur) return { empty: true, dim: false, segments: [] };
  return { empty: false, dim: now - seenAt(cur) > STALE_AFTER_S, segments: windowsOf(cur.limits).map((w) => segmentView(w, now)) };
}

/**
 * The popup: { empty, status, dim, rows }. The status names the terminal the value came from and
 * how old it is: "updated" when the mod saw it change, "seen" when it was there already.
 */
export function cardModel(cur, now) {
  if (!cur) return { empty: true, status: "", dim: false, rows: [] };
  const age = `${cur.exact ? "updated" : "seen"} ${ago(seenAt(cur), now)}`;
  return {
    empty: false,
    status: `${cur.address} · ${age}`,
    dim: now - seenAt(cur) > STALE_AFTER_S,
    rows: windowsOf(cur.limits).map((w) => cardRow(w, now)),
  };
}

const GROUP_W = 20;
const CHAR_W = 7;
const LABEL_CHAR_W = 6.5;
const SEGMENT_BAR_W = 30;
const GAP_W = 12;
const LABEL_GAP_W = 8;

/** What a segment's number reads at `density`. */
export function segmentText(s, density) {
  if (density === DENSITY.PERCENT) return s.percent;
  return density === DENSITY.BRIEF ? s.brief : s.text;
}

function segmentWidth(s, density) {
  const text = CHAR_W * segmentText(s, density).length + GAP_W;
  if (density >= DENSITY.NO_LABELS) return text;
  const label = LABEL_GAP_W + LABEL_CHAR_W * s.short.length;
  return density === DENSITY.NO_BARS ? label + text : label + SEGMENT_BAR_W + text;
}

/** The fullest density whose estimated width fits `widthPx`, else PERCENT. */
export function chooseDensity(model, widthPx) {
  const steps = [DENSITY.FULL, DENSITY.NO_BARS, DENSITY.NO_LABELS, DENSITY.BRIEF];
  return steps.find((d) => GROUP_W + model.segments.reduce((a, s) => a + segmentWidth(s, d), 0) <= widthPx) ?? DENSITY.PERCENT;
}
