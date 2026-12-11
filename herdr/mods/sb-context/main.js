// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Ehsan Rahman
// The pill and the popup's rows are modified from main.js of the context-monitor mod
// (https://github.com/EMRahman/herdr-context-monitor): one pill for the focused agent instead of
// one per usage group, read from labels instead of transcripts, in a Herdr popup instead of a
// popover.
//
// Bottom-bar segment: the used context percent of the focused agent (context.js), hidden when
// the focused terminal is no agent. A click opens the popup, the same mod with `popup` and
// `terminal` set: the agent's row and, for a chat-view session, the tokens per category.
//
// With `part: "model"` it draws the focused agent's model instead, from its `claude.model`
// label, hidden without one. Its popup, with `part`, `popup` and `terminal` set, shows the
// model's name and id; a label without an id opens none.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, focused, props, shared, terminals, theme } from "herdr";
import { focusedAgent, contextPercent, breakdown, breakdownKey, model } from "./context.js";
import { tokens } from "./format.js";
import { openPopup, opens } from "./segment.js";

const NAME = "sb-context";
// Use above this share is shown in bold red: models get less reliable as their context fills.
const HIGH = 50;
const ROW_H = 28;
const POPUP_W = 280;
const NOTE = "A breakdown by category needs a chat-view session.";

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it, and Codex's blinking "[ ! ] " / "[ . ] " mark.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// 126000 -> "126k", 1000000 -> "1M".
const count = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// "Context 58% left · 126k of 300k tokens", the token part when the chat view reported them.
function contextHint(pct, b) {
  const left = pct == null ? "Context use not reported" : `Context ${100 - pct}% left`;
  return b?.total != null && b.max ? `${left} · ${count(b.total)} of ${count(b.max)} tokens` : left;
}

// The bar's pill: at most 22 px high in the bar's 36 px row, at the right end of its block.
const pillRoot = (id, pill) => h_flex().id(`${id}-root`).size_full().min_w(0).items_center().justify_end().px(2).child(pill);

function pillFace(t) {
  return h_flex().h(22).min_w(0).items_center().justify_center().rounded_full().bg(t.hover);
}

// The popup's body: rows of the context-monitor list, in the frame Herdr draws.
const popupBody = (id, rows) => v_flex().id(id).size_full().p(4).text_size(13).children(rows);

const rowFace = (id) => h_flex().id(id).h(ROW_H).px(8).flex_none().rounded(8).items_center().gap(9);

export default class Context extends View {
  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.part === "model") return p.popup ? this.modelDetail(t, p.terminal) : this.model(t);
    if (p.popup) return this.detail(t, p.terminal);
    const address = focusedAgent(focused(), agents());
    if (!address) return div().id("sb-context-root").size_0();
    const raw = contextPercent(terminals(), address);
    const pct = raw == null ? null : Math.round(raw);
    const b = breakdown(shared(breakdownKey(address)));
    const high = pct > HIGH;
    const color = high ? t.ansi1 : t.dim;
    const popupH = 8 + ROW_H * (1 + (b?.rows.length ?? 1));
    const face = opens(pillFace(t)
      .id("sb-context")
      .flex_none()
      .pl(7)
      .pr(8)
      .gap(4)
      .hover((s) => s.bg(t.selected))
      .tooltip(contextHint(pct, b))
      .child(svg(`mods/${NAME}/database.svg`).size(11).flex_none().text_color(color))
      .child(div().text_size(12).font_medium().text_color(pct == null ? t.dim : high ? t.ansi1 : t.foreground)
        .when(high, (el) => el.font_bold()).child(pct == null ? "—" : `${pct}%`)),
    "sb-context", (anchor) => openPopup(NAME, { terminal: address }, POPUP_W, popupH, anchor));
    return pillRoot("sb-context", face);
  }

  // The context-monitor row of the agent at `address`: its icon, space, title and percent.
  agentRow(t, address, pct, b) {
    const a = agents().find((x) => x.address === address);
    const high = pct > HIGH;
    const value = div()
      .flex_none()
      .text_size(12)
      .text_color(high ? t.ansi1 : t.dim)
      .when(high, (el) => el.font_bold())
      .child(`⛁ ${pct == null ? "—" : `${pct}%`}`);
    const pic = icon(a?.program, 16, t.foreground);
    const detail = clean(a?.title);
    return rowFace(`ctx-${address}`)
      .bg(t.selected)
      .tooltip(contextHint(pct, b))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(5)
          .items_center()
          .child(div().flex_none().max_w(110).truncate().text_color(t.foreground).child(a?.space_name || a?.program?.name || address || "no agent"))
          .when(Boolean(detail), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${detail}`))),
      )
      .child(value);
  }

  detail(t, address) {
    const raw = contextPercent(terminals(), address);
    const b = breakdown(shared(breakdownKey(address)));
    const pct = raw ?? b?.percent;
    const head = this.agentRow(t, address, pct == null ? null : Math.round(pct), b);
    if (!b) return popupBody("sb-context-popup", [head, rowFace("ctx-note").text_size(12).text_color(t.dim).child(div().truncate().child(NOTE))]);
    const share = (n) => (b.max ? `${Math.round((100 * n) / b.max)}%` : "");
    return popupBody("sb-context-popup", [
      head,
      ...b.rows.map((r) => {
        const color = r.kind === "used" ? t.foreground : t.dim;
        return rowFace(`ctx-cat-${r.id}`)
          .child(div().flex_1().min_w(0).truncate().text_color(color).child(r.name))
          .child(div().flex_none().text_size(12).text_color(color).child(tokens(r.tokens)))
          .child(div().w(32).flex_none().flex().justify_end().text_size(12).text_color(t.dim).child(share(r.tokens)));
      }),
    ]);
  }

  model(t) {
    const address = focusedAgent(focused(), agents());
    const m = address ? model(terminals(), address) : null;
    if (!m) return div().id("sb-model-root").size_0();
    const face = pillFace(t)
      .id("sb-model")
      .px(8)
      .text_size(12)
      .font_medium()
      .text_color(t.foreground)
      .child(div().min_w(0).truncate().child(m.name));
    if (!m.id) return pillRoot("sb-model", face);
    return pillRoot("sb-model", opens(face.hover((s) => s.bg(t.selected)), "sb-model",
      (anchor) => openPopup(NAME, { part: "model", terminal: address }, POPUP_W, 8 + ROW_H * 2, anchor)));
  }

  modelDetail(t, address) {
    const m = model(terminals(), address);
    const row = (id, label, value) => rowFace(id)
      .child(div().w(56).flex_none().text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(value ?? "—"));
    return popupBody("sb-model-popup", [row("model-name", "Model", m?.name), row("model-id", "Id", m?.id)]);
  }
}
