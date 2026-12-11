// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Ehsan Rahman
// The pill is modified from main.js of the context-monitor mod
// (https://github.com/EMRahman/herdr-context-monitor): one pill for the focused agent instead of
// one per usage group, read from labels instead of transcripts.
//
// Bottom-bar segment: the used context percent of the shown session's agent (agent.js,
// context.js), hidden when the shown space has no agent. A click toggles the right panel's
// Context panel (context-facey), as the rail's Context button does.
//
// With `part: "model"` it draws that agent's model instead, from its `claude.model` label,
// hidden without one; it opens nothing.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, focused, layout, props, run, spaces, terminals, theme } from "herdr";
import { contextPercent, model, panelToggle } from "./context.js";
import { shownAgent } from "./agent.js";

const NAME = "sb-context";

/** The address of the shown session's agent, null without one. */
const sessionAgent = () => shownAgent(spaces().find((s) => s.active), agents(), focused(), terminals())?.address ?? null;
// Use above this share is shown in bold red: models get less reliable as their context fills.
const HIGH = 50;

// "Context 58% left", and what a click does.
const contextHint = (pct) => `${pct == null ? "Context use not reported" : `Context ${100 - pct}% left`} · Click: Context panel`;

export default class Context extends View {
  render() {
    const t = theme();
    if (props()?.part === "model") return this.model(t);
    const address = sessionAgent();
    if (!address) return div().id("sb-context-root").size_0();
    const raw = contextPercent(terminals(), address);
    const pct = raw == null ? null : Math.round(raw);
    const high = pct > HIGH;
    const color = high ? t.ansi1 : t.dim;
    // The bar's pill: at most 22 px high in the bar's 36 px row, at the right end of its block.
    return h_flex().id("sb-context-root").size_full().min_w(0).items_center().justify_end().px(2)
      .child(h_flex().id("sb-context").h(22).min_w(0).flex_none().pl(7).pr(8).gap(4)
        .items_center().justify_center().rounded_full().bg(t.hover)
        .cursor_pointer()
        .hover((s) => s.bg(t.selected))
        .tooltip(contextHint(pct))
        .on_click(() => panelToggle(layout()).forEach(([name, args]) => run(name, args)))
        .child(svg(`mods/${NAME}/database.svg`).size(11).flex_none().text_color(color))
        .child(div().text_size(12).font_medium().text_color(pct == null ? t.dim : high ? t.ansi1 : t.foreground)
          .when(high, (el) => el.font_bold()).child(pct == null ? "—" : `${pct}%`)));
  }

  // The model as plain text at the right end of its block, the last thing in the bar: no popup,
  // the full name and id in its tooltip. No right padding on the block: the text ends 8 px before
  // its right edge, so the bar's last segment sits close to the window's edge.
  model(t) {
    const address = sessionAgent();
    const m = address ? model(terminals(), address) : null;
    if (!m) return div().id("sb-model-root").size_0();
    return h_flex().id("sb-model-root").size_full().min_w(0).items_center().justify_end().pl(2)
      .child(h_flex().id("sb-model").h(22).min_w(0).pl(4).pr(8).items_center()
        .text_size(12).font_medium().text_color(t.foreground)
        .tooltip(m.id ? `${m.name} · ${m.id}` : m.name)
        .child(div().min_w(0).truncate().child(m.name)));
  }
}
