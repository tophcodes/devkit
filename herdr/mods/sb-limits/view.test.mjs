// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Anton Nozikov
// The time.js tests are modified from test/format.test.js of the usage-limits mod
// (https://github.com/nozikov/herdr-usage-limits).
import { test } from "node:test";
import assert from "node:assert/strict";
import { timeLeft, level, pace, ago } from "./time.js";
import { DENSITY, windowsOf, barModel, cardModel, chooseDensity, segmentText } from "./view.js";

const NOW = Date.UTC(2026, 10, 4, 8, 0, 0) / 1000;

test("timeLeft", () => {
  assert.equal(timeLeft(38 * 60), "38m");
  assert.equal(timeLeft(4 * 3600 + 600), "4h 10m");
  assert.equal(timeLeft(2 * 86400 + 6 * 3600), "2d 6h");
  assert.equal(timeLeft(20), "<1m");
  assert.equal(timeLeft(-5), "<1m");
});

test("level thresholds", () => {
  assert.equal(level(69), "ok");
  assert.equal(level(70), "warn");
  assert.equal(level(89), "warn");
  assert.equal(level(90), "hot");
});

test("pace: weekly 50% with 2d 10h left → elapsed ≈ 0.6548, under", () => {
  const p = pace({ percent: 50, resetsAt: NOW + 58 * 3600, durationSec: 604800 }, NOW);
  assert.ok(Math.abs(p.elapsed - 0.6548) < 0.001, String(p.elapsed));
  assert.equal(p.verdict, "under");
});

test("pace: weekly 80% with 5d left → ahead; 35% at 2/7 → on pace", () => {
  assert.equal(pace({ percent: 80, resetsAt: NOW + 5 * 86400, durationSec: 604800 }, NOW).verdict, "ahead");
  assert.equal(pace({ percent: 35, resetsAt: NOW + 5 * 86400, durationSec: 604800 }, NOW).verdict, "on pace");
});

test("pace: unknown duration or reset → null", () => {
  assert.equal(pace({ percent: 5, resetsAt: null, durationSec: 604800 }, NOW), null);
  assert.equal(pace({ percent: 5, resetsAt: NOW + 10, durationSec: null }, NOW), null);
});

test("ago", () => {
  assert.equal(ago(NOW - 30, NOW), "just now");
  assert.equal(ago(NOW - 5 * 60, NOW), "5 min ago");
  assert.equal(ago(NOW - 3 * 3600, NOW), "3 h ago");
  assert.equal(ago(NOW - 2 * 86400, NOW), "2 d ago");
});

// `newest` (limits.js) as it returns a label seen at NOW - `ageS`.
const cur = (five, seven, ageS = 0, exact = true) => ({
  address: "fram/t2",
  at: (NOW - ageS) * 1000,
  exact,
  limits: {
    fiveHour: five == null ? null : { used: five, resetsAt: NOW + 2 * 3600 },
    sevenDay: seven == null ? null : { used: seven, resetsAt: NOW + 3 * 86400 },
  },
});

test("windowsOf gives the label's windows their names and durations", () => {
  assert.deepEqual(windowsOf(cur(40.4, 67).limits), [
    { id: "session", short: "5h", long: "5-hour", percent: 40, resetsAt: NOW + 7200, durationSec: 18000 },
    { id: "weekly_all", short: "wk", long: "Weekly", percent: 67, resetsAt: NOW + 259200, durationSec: 604800 },
  ]);
  assert.deepEqual(windowsOf(cur(null, 12).limits).map((w) => w.id), ["weekly_all"]);
});

test("no label: an empty bar and card", () => {
  assert.equal(barModel(null, NOW).empty, true);
  assert.equal(cardModel(null, NOW).empty, true);
});

test("the bar adds the time to reset to a window that warns", () => {
  const [five, week] = barModel(cur(78, 41), NOW).segments;
  assert.equal(five.text, "78% · 2h 0m");
  assert.equal(five.level, "warn");
  assert.equal(week.text, "41%");
  assert.ok(Math.abs(five.tick - 0.6) < 1e-9);
});

test("a window past its reset reads as a dash", () => {
  const c = cur(50, 41);
  c.limits.fiveHour.resetsAt = NOW - 1;
  assert.equal(barModel(c, NOW).segments[0].text, "—");
  assert.equal(cardModel(c, NOW).rows[0].detail, "reset, waiting for a new reading");
});

test("the card names the source and the age, and dims a stale value", () => {
  assert.equal(cardModel(cur(10, 20, 5 * 60), NOW).status, "fram/t2 · updated 5 min ago");
  assert.equal(cardModel(cur(10, 20, 30, false), NOW).status, "fram/t2 · seen just now");
  assert.equal(cardModel(cur(10, 20, 5 * 60), NOW).dim, false);
  assert.equal(cardModel(cur(10, 20, 20 * 60), NOW).dim, true);
  assert.equal(barModel(cur(10, 20, 20 * 60), NOW).dim, true);
});

test("the bar picks the fullest form that fits, down to the percent alone", () => {
  const calm = barModel(cur(40, 67), NOW);
  assert.equal(chooseDensity(calm, Infinity), DENSITY.FULL);
  assert.equal(chooseDensity(calm, 114), DENSITY.NO_LABELS);
  const busy = barModel(cur(78, 91), NOW);
  const d = chooseDensity(busy, 114);
  assert.equal(d, DENSITY.PERCENT);
  assert.deepEqual(busy.segments.map((s) => segmentText(s, d)), ["78%", "91%"]);
});
