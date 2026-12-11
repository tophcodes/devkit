import test from "node:test";
import assert from "node:assert/strict";
import { LABEL, parseLimits, observe, newest } from "./limits.js";
import { pct, level, span, clock, tokens } from "./format.js";

// The label as claude-statusline writes it (jq -c over the status line input's rate_limits).
const label = (five, seven, r5 = 1796993400, r7 = 1797094800) =>
  JSON.stringify({ five_hour: five == null ? null : { used_percentage: five, resets_at: r5 }, seven_day: seven == null ? null : { used_percentage: seven, resets_at: r7 } });
const term = (address, raw) => ({ address, labels: raw == null ? {} : { [LABEL]: raw } });

test("parseLimits reads both windows", () => {
  assert.deepEqual(parseLimits(label(40, 67)), {
    fiveHour: { used: 40, resetsAt: 1796993400 },
    sevenDay: { used: 67, resetsAt: 1797094800 },
  });
});

test("parseLimits keeps a window that is null as null", () => {
  assert.deepEqual(parseLimits(label(null, 12)).fiveHour, null);
  assert.equal(parseLimits(label(null, 12)).sevenDay.used, 12);
});

test("parseLimits refuses garbage and empty windows", () => {
  assert.equal(parseLimits("{"), null);
  assert.equal(parseLimits("null"), null);
  assert.equal(parseLimits(label(null, null)), null);
  assert.equal(parseLimits('{"five_hour":{"used_percentage":null}}'), null);
});

test("no label: nothing to show", () => {
  const seen = new Map();
  observe(seen, [term("t1"), term("fram/t2")], 1000);
  assert.equal(newest(seen), null);
});

test("two machines report: the label that changed last wins", () => {
  const seen = new Map();
  observe(seen, [term("t1", label(10, 50)), term("fram/t2", label(20, 55))], 1000);
  observe(seen, [term("t1", label(30, 60)), term("fram/t2", label(20, 55))], 5000);
  const cur = newest(seen);
  assert.equal(cur.address, "t1");
  assert.equal(cur.at, 5000);
  assert.equal(cur.exact, true);
  assert.equal(cur.limits.fiveHour.used, 30);
});

test("values first seen together: the later window, then the higher use, wins", () => {
  const seen = new Map();
  observe(seen, [term("t1", label(80, 50, 1000)), term("fram/t2", label(5, 51, 2000)), term("t3", label(4, 51, 2000))], 1000);
  const cur = newest(seen);
  assert.equal(cur.address, "fram/t2");
  assert.equal(cur.exact, false);
});

test("a terminal that drops the label drops out", () => {
  const seen = new Map();
  observe(seen, [term("t1", label(10, 50))], 1000);
  observe(seen, [term("t1")], 2000);
  assert.equal(seen.size, 0);
});

test("an unchanged value keeps its time", () => {
  const seen = new Map();
  observe(seen, [term("t1", label(10, 50))], 1000);
  observe(seen, [term("t1", label(10, 50))], 9000);
  assert.equal(seen.get("t1").at, 1000);
});

test("format helpers", () => {
  assert.equal(pct(41.6), "42%");
  assert.equal(pct(null), "—");
  assert.deepEqual([level(74), level(75), level(90), level(null)], [null, "ansi3", "ansi1", null]);
  assert.deepEqual([span(30e3), span(4 * 60e3), span(3 * 3600e3), span(3 * 86400e3)], ["now", "4 min", "3 h", "3 d"]);
  const now = new Date(2026, 11, 11, 9, 0).getTime();
  assert.equal(clock(new Date(2026, 11, 11, 14, 5).getTime() / 1000, now), "14:05");
  assert.equal(clock(new Date(2026, 11, 12, 9, 0).getTime() / 1000, now), "Sat 09:00");
  assert.deepEqual([tokens(408), tokens(2621), tokens(963971), tokens(1e6)], ["408", "2.6k", "964k", "1.0M"]);
});
