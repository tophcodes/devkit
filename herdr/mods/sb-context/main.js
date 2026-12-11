// Bottom-bar segment: the used context percent of the focused agent (context.js), hidden when
// the focused terminal is no agent. A click opens the popup, the same mod with `popup` and
// `terminal` set: the total, and for a chat-view session the tokens per category.
import { View, div } from "gpui-kit";
import { agents, focused, props, shared, terminals, theme } from "herdr";
import { focusedAgent, contextPercent, breakdown, breakdownKey } from "./context.js";
import { pct, level, tokens } from "./format.js";
import { chip, tag, openPopup, popup, line } from "./segment.js";

const ROW_H = 22;

export default class Context extends View {
  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.popup) return this.detail(t, p.terminal);
    const address = focusedAgent(focused(), agents());
    if (!address) return div().id("sb-context-root").size_0();
    const used = contextPercent(terminals(), address);
    return chip(t, "sb-context", [tag(t, "ctx"), div().text_color(t[level(used)] ?? t.foreground).child(pct(used))], () => {
      const rows = breakdown(shared(breakdownKey(address)))?.rows.length ?? 1;
      openPopup("sb-context", { terminal: address }, 300, 96 + rows * ROW_H);
    });
  }

  detail(t, address) {
    const used = contextPercent(terminals(), address);
    const b = breakdown(shared(breakdownKey(address)));
    const title = `Context of ${address ?? "no agent"}`;
    if (!b) {
      return popup(t, "sb-context-popup", title, [
        line(t, "Used", [div().text_color(t[level(used)] ?? t.foreground).child(pct(used))]),
        div().text_color(t.muted).child("A breakdown by category needs a chat-view session."),
      ]);
    }
    const share = (n) => (b.max ? pct((100 * n) / b.max) : "");
    return popup(t, "sb-context-popup", title, [
      line(t, "Used", [
        div().w(56).text_color(t[level(used)] ?? t.foreground).child(pct(used ?? b.percent)),
        div().text_color(t.muted).child(`${tokens(b.total)} of ${tokens(b.max)} tokens`),
      ]),
      ...b.rows.map((r) => line(t, r.name, [
        div().w(56).text_color(r.kind === "used" ? t.foreground : t.muted).child(tokens(r.tokens)),
        div().text_color(t.muted).child(share(r.tokens)),
      ], r.kind === "used" ? t.foreground : t.muted)),
    ]);
  }
}
