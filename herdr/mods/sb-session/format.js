// Number and time formatting for the bottom-bar segments. No herdr imports, so it runs under
// `node` (limits.test.mjs, context.test.mjs, session.test.mjs). sb-limits, sb-context and
// sb-session each hold this file; keep the copies identical.

/** A number from a number or a numeric string, else null. */
export const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

/** "42%", or a dash without a value. */
export const pct = (v) => (num(v) == null ? "—" : `${Math.round(num(v))}%`);

/** The theme colour name a used percentage warns with: red from 90, yellow from 75, else null. */
export const level = (v) => (num(v) == null ? null : num(v) >= 90 ? "ansi1" : num(v) >= 75 ? "ansi3" : null);

/** A duration in milliseconds, short: "now", "4 min", "3 h", "2 d". */
export function span(ms) {
  const min = Math.floor(Math.max(0, ms) / 60000);
  if (min < 1) return "now";
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} d`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n) => String(n).padStart(2, "0");

/** Unix seconds as local time: "14:30" on the day of `nowMs`, else "Fri 14:30". */
export function clock(sec, nowMs) {
  const d = new Date(sec * 1000);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return d.toDateString() === new Date(nowMs).toDateString() ? time : `${DAYS[d.getDay()]} ${time}`;
}

/** A token count, short: "408", "2.6k", "964k", "1.0M". */
export function tokens(n) {
  const v = num(n) ?? 0;
  if (v < 1000) return String(Math.round(v));
  if (v < 10000) return `${(v / 1000).toFixed(1)}k`;
  if (v < 1e6) return `${Math.round(v / 1000)}k`;
  return `${(v / 1e6).toFixed(1)}M`;
}
