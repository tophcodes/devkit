// Bottom-bar segment: CPU and memory of the focused space's machine. A click opens the popup,
// the same mod with `popup` set, listing CPU, memory and disk of every machine herdr-core knows,
// unreachable ones marked.
//
// One copy collects: the first bar copy to start (module scope is shared by every copy). Every
// 10 seconds while the window is active it runs stats.js's script once on each machine, and
// asks a machine that fails less often, up to every 5 minutes. It writes the figures to shared
// state `sb-machines.stats` only when a number as drawn changes, because every write redraws
// every mod. The figures are cleared when the collector starts and closes, so shared state
// saved with an older run never shows as current.
import { View, div } from "gpui-kit";
import { exec, focused, machines, props, setShared, shared, spaces, theme, window, checking } from "herdr";
import { SH, parseSh, shownKey, nextDelay } from "./stats.js";
import { chip, tag, openPopup, popup, line } from "./segment.js";

const KEY = "sb-machines.stats";
const INTERVAL_MS = 10000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15000;
const ROW_H = 22;

let collector = null;

// Machine keys: "" for this computer, else the name `hc machine ls` gives.
const machineKeys = () => ["", ...machines().map((m) => m.name).filter(Boolean)];
const pctText = (v) => (v == null ? "—" : `${Math.round(v)}%`);
const warn = (t, v) => (v >= 90 ? t.ansi1 : v >= 75 ? t.ansi3 : t.foreground);

export default class Machines extends View {
  init(_p, cx) {
    this.state = new Map(); // key -> { busy, next, fails }
    this.data = {};         // key -> figures as published
    this.shown = {};        // key -> shownKey of what was published
    if (checking() || props()?.popup) return;
    cx.timer.every(1000, (cx) => this.tick(cx));
    this.tick(cx);
  }

  async close() {
    if (collector !== this) return;
    collector = null;
    setShared(KEY, null);
  }

  store(k, s) {
    this.data[k] = s;
    const key = shownKey(s);
    if (key === this.shown[k]) return;
    this.shown[k] = key;
    setShared(KEY, { ...this.data });
  }

  tick(cx) {
    if (collector && collector !== this) return;
    if (!collector) {
      collector = this;
      if (shared(KEY) != null) setShared(KEY, null);
    }
    if (!window()?.active) return;
    const now = Date.now();
    const unavailable = new Set(machines().filter((m) => m.layout === "unavailable").map((m) => m.name ?? ""));
    for (const k of machineKeys()) {
      if (!this.state.has(k)) this.state.set(k, { busy: false, next: 0, fails: 0 });
      const st = this.state.get(k);
      if (st.busy || now < st.next) continue;
      if (unavailable.has(k)) {
        // herdr-core reports the machine offline: no exec, ask again on the backoff.
        st.fails += 1;
        st.next = now + nextDelay(st.fails, INTERVAL_MS, MAX_BACKOFF_MS);
        this.store(k, { error: "offline" });
        continue;
      }
      st.busy = true;
      cx.spawn(async () => {
        let s;
        try {
          const r = await exec("sh", ["-c", SH], { on: k || null, timeout: TIMEOUT_MS });
          s = parseSh(r.stdout);
          if (!s) throw new Error(`stats script exited ${r.code}`);
          st.fails = 0;
        } catch (e) {
          st.fails += 1;
          s = { error: String(e?.message ?? e).slice(0, 200) };
        } finally {
          st.busy = false;
          st.next = Date.now() + nextDelay(st.fails, INTERVAL_MS, MAX_BACKOFF_MS);
        }
        this.store(k, s);
      });
    }
  }

  render() {
    const t = theme();
    const stats = shared(KEY) ?? {};
    return props()?.popup ? this.detail(t, stats) : this.bar(t, stats);
  }

  bar(t, stats) {
    const f = focused();
    const space = spaces().find((s) => s.id === f?.space) ?? spaces().find((s) => s.active);
    const k = space?.machine ?? "";
    const s = stats[k];
    const name = k || s?.host || "local";
    const body = !s ? [tag(t, name), div().child("—")]
      : s.error ? [tag(t, name), div().text_color(t.ansi1).child("unreachable")]
      : [tag(t, name), tag(t, "cpu"), div().text_color(warn(t, s.cpu)).child(pctText(s.cpu)),
          tag(t, "mem"), div().text_color(warn(t, s.ram)).child(pctText(s.ram))];
    return chip(t, "sb-machines", body, (anchor) => openPopup("sb-machines", {}, 340, 78 + machineKeys().length * ROW_H, anchor));
  }

  detail(t, stats) {
    const cell = (v) => div().w(56).text_color(warn(t, v)).child(pctText(v));
    const head = line(t, "", ["CPU", "Memory", "Disk"].map((h) => div().w(56).text_color(t.muted).child(h)));
    const rows = machineKeys().map((k) => {
      const s = stats[k];
      const name = k || s?.host || "this computer";
      if (!s) return line(t, name, [div().text_color(t.muted).child("reading…")]);
      if (s.error) return line(t, name, [div().text_color(t.ansi1).child("unreachable")]);
      return line(t, name, [cell(s.cpu), cell(s.ram), cell(s.disk)], t.foreground);
    });
    return popup(t, "sb-machines-popup", "Machines", [head, ...rows]);
  }
}
