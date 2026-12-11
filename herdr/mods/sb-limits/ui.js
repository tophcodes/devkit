// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Anton Nozikov
// Modified from ui/kit.js, ui/bar.js, ui/card.js and ui/panel.js of the usage-limits mod
// (https://github.com/nozikov/herdr-usage-limits): one Claude group, drawn inside this bar's chip
// and inside a Herdr popup, which brings its own frame.
//
// The bar's group (Claude icon, then per window a label, a usage bar and the percent) and the
// popup's card (a header with the value's source and age, then per window a row with a usage bar,
// the percent and the time to its reset).
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { DENSITY, segmentText } from "./view.js";

const NO_READING = "—";
const DIMMED = 0.55;
const LEFT_COLUMN_W = 48;
const PERCENT_COLUMN_W = 36;
const ICON_SIZE = 13;
const BAR_W = 30;
const PANEL_BAR_W = 110;

// The program icon Herdr ships for Claude Code.
const claudeIcon = () => image("icons/claude.svg").size(ICON_SIZE).flex_none();

function levelColor(level, t) {
  if (level === "hot") return t.ansi1 ?? t.blocked;
  if (level === "warn") return t.ansi3 ?? t.done;
  return t.ansi2 ?? t.working;
}

const limitNumberColor = (level, text, t) => (text === NO_READING ? t.dim : levelColor(level, t));

// A 4 px track filled to `fill` (0..1), with a tick at `tick` (the share of the window's time
// that has passed) when known.
function usageBar(width, fill, tick, color, t) {
  return div().relative().w(width).h(4).rounded(2).bg(t.border).flex_none()
    .child(div().absolute().left(0).top(0).h(4).rounded(2).w(Math.round(width * fill)).bg(color))
    .when(tick != null, (b) => b.child(div().absolute().top(-2).left(Math.round(width * tick)).w(1).h(8).bg(t.foreground).opacity(0.75)));
}

const numberCell = (width, text) => div().w(width).flex_none().flex().justify_end().whitespace_nowrap().child(text);

const label = (text, t) => div().text_size(10.5).text_color(t.dim).child(text);

function segment(s, density, t) {
  return h_flex().gap(5).items_center().flex_none()
    .when(density < DENSITY.NO_LABELS, (e) => e.child(label(s.short, t)))
    .when(density === DENSITY.FULL, (e) => e.child(usageBar(BAR_W, s.fill, s.tick, levelColor(s.level, t), t)))
    .child(div().whitespace_nowrap().text_color(limitNumberColor(s.level, s.text, t)).child(segmentText(s, density)));
}

/** The bar's content for `model` (barModel) at `density`. */
export function barGroup(model, density, t) {
  const group = h_flex().id("ul-claude").gap(density === DENSITY.FULL ? 10 : 8).items_center().flex_none()
    .opacity(model.dim ? DIMMED : 1)
    .child(claudeIcon());
  if (model.empty) return group.child(div().text_color(t.dim).child(NO_READING));
  return group.children(model.segments.map((s) => segment(s, density, t)));
}

function cardRow(r, t) {
  return v_flex().gap(3)
    .child(h_flex().id(`ul-row-claude-${r.id}`).gap(8).items_center()
      .when(r.hint != null, (e) => e.tooltip(r.hint))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(r.long))
      .child(usageBar(PANEL_BAR_W, r.fill, r.tick, levelColor(r.level, t), t))
      .child(numberCell(PERCENT_COLUMN_W, r.percent).text_color(limitNumberColor(r.level, r.percent, t)))
      .child(numberCell(LEFT_COLUMN_W, r.left).text_size(11).text_color(t.dim)))
    .when(r.detail !== "", (e) => e.child(div().text_size(11).text_color(t.dim).truncate().child(r.detail)));
}

function header(card, t) {
  return h_flex().id("ul-head-claude").gap(6).items_center()
    .child(claudeIcon())
    .child(div().flex_none().font_semibold().child("Claude"))
    .child(div().flex_1())
    .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(card.empty ? "no session reported limits" : card.status));
}

/** The popup's body for `card` (cardModel). */
export function limitsPanel(card, t) {
  return v_flex().id("ul-panel-body").size_full().p(12).gap(8).text_size(12).text_color(t.foreground)
    .child(header(card, t))
    .when(!card.empty, (e) => e.child(v_flex().gap(6).opacity(card.dim ? DIMMED : 1).children(card.rows.map((r) => cardRow(r, t)))));
}
