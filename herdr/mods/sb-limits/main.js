// Bottom-bar segment: the used percent of Claude Code's 5 hour and weekly windows, from the
// newest `claude.limits` label of any agent (limits.js). A click opens the popup, the same mod
// with `popup` set, which shows both windows with their reset times and how old the value is.
import { View, div } from "gpui-kit";
import { props, terminals, theme } from "herdr";
import { observe, newest } from "./limits.js";
import { pct, level, span, clock } from "./format.js";
import { chip, tag, openPopup, popup, line } from "./segment.js";

// What the mod has seen of each terminal's label. Module scope is shared by the bar's copy and
// the popup's, so the popup knows when the bar saw a value change.
const seen = new Map();

// A percent in the bar takes the width of "100%" in 12 px Geist, right-aligned, so the chip keeps
// its width as the value changes and the bar's blocks can be sized to it.
const VALUE_W = 31;

export default class Limits extends View {
  render() {
    const t = theme();
    const now = Date.now();
    observe(seen, terminals(), now);
    const cur = newest(seen);
    return props()?.popup ? this.detail(t, cur, now) : this.bar(t, cur);
  }

  bar(t, cur) {
    const value = (label, w) => [tag(t, label), div().min_w(VALUE_W).text_right().text_color(t[level(w?.used)] ?? t.foreground).child(pct(w?.used))];
    const body = cur
      ? [...value("5h", cur.limits.fiveHour), ...value("wk", cur.limits.sevenDay)]
      : [tag(t, "limits"), div().child("—")];
    return chip(t, "sb-limits", body, () => openPopup("sb-limits", {}, 300, cur ? 150 : 80));
  }

  detail(t, cur, now) {
    if (!cur) return popup(t, "sb-limits-popup", "Claude Code limits", [div().text_color(t.muted).child("No session reported limits.")]);
    const row = (label, w) => line(t, label, w
      ? [
          div().w(40).text_color(t[level(w.used)] ?? t.foreground).child(pct(w.used)),
          div().text_color(t.muted).child(w.resetsAt == null ? "" : `resets ${clock(w.resetsAt, now)}, in ${span(w.resetsAt * 1000 - now)}`),
        ]
      : [div().text_color(t.muted).child("not reported")]);
    const age = cur.exact ? `updated ${span(now - cur.at)} ago` : `seen ${span(now - cur.at)} ago, set earlier`;
    return popup(t, "sb-limits-popup", "Claude Code limits", [
      row("5 hours", cur.limits.fiveHour),
      row("Week", cur.limits.sevenDay),
      div().text_color(t.muted).child(`From ${cur.address}, ${age}`),
    ]);
  }
}
