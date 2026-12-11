// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Anton Nozikov
// Modified from lib/format.js of the usage-limits mod
// (https://github.com/nozikov/herdr-usage-limits).
//
// Time left, warning level, pace and age of a limits window. Times are Unix seconds. No herdr
// imports, so it runs under `node` (view.test.mjs).

const WARN = 70;
const HOT = 90;
const PACE_MARGIN_POINTS = 10;

/** Seconds as "<1m", "38m", "4h 10m" or "2d 6h". */
export function timeLeft(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return "<1m";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** "hot" from 90 percent, "warn" from 70, else "ok". */
export function level(percent) {
  if (percent >= HOT) return "hot";
  if (percent >= WARN) return "warn";
  return "ok";
}

function verdict(percent, clock) {
  if (percent > clock + PACE_MARGIN_POINTS) return "ahead";
  if (percent < clock - PACE_MARGIN_POINTS) return "under";
  return "on pace";
}

/**
 * How far window `w` ({ percent, resetsAt, durationSec }) is through its time at `now`:
 * { elapsed 0..1, verdict "ahead" | "under" | "on pace" }, or null without a reset or duration.
 */
export function pace(w, now) {
  if (w.resetsAt == null || !w.durationSec) return null;
  const elapsed = Math.min(1, Math.max(0, 1 - (w.resetsAt - now) / w.durationSec));
  return { elapsed, verdict: verdict(w.percent, elapsed * 100) };
}

/** The time since `epoch` as "just now", "5 min ago", "3 h ago" or "2 d ago". */
export function ago(epoch, now) {
  const s = Math.max(0, now - epoch);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
