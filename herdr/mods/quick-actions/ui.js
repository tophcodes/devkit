// Copyright (c) 2026 Douglas Cunha
// Licensed under the MIT License; the full text is in herdr/LICENSES/MIT-quick-actions.txt.
// Modified from the quick-actions mod of herdr-powertools.
//
// The small parts of the popup and the dialog: icons, buttons, fields. Colours are theme names
// only, so the layout's theme decides them.

import { div, svg } from "gpui-kit";
import { h_flex, Input, Textarea } from "gpui-base";
import { settings } from "herdr";

export const icon = (name) => `mods/quick-actions/${name}.svg`;
export const mono = () => settings()?.font_family ?? "monospace";

/** A text button. kind: "primary" | "plain" | "danger". */
export function button(t, id, text, action, { kind = "plain", iconName = null, disabled = false } = {}) {
  const primary = kind === "primary";
  const fg = disabled ? t.dim : primary ? t.accent_foreground : kind === "danger" ? t.ansi1 : t.foreground;
  return h_flex().id(id).h(28).px(12).gap(6).items_center().flex_none().rounded(8)
    .border_1().border_color(primary ? t.accent : t.border).bg(primary ? t.accent : t.surface)
    .text_color(fg).text_size(12).font_medium()
    .when(disabled, (el) => el.opacity(0.6))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => { cx.stop_propagation(); action(cx); }))
    .when(Boolean(iconName), (el) => el.child(svg(icon(iconName)).size(13).flex_none().text_color(fg)))
    .when(Boolean(text), (el) => el.child(text));
}

/** A square icon button. */
export function iconButton(t, id, iconName, tip, action, color = null) {
  return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(7).cursor_pointer()
    .hover((s) => s.bg(t.hover)).tooltip(tip)
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(svg(icon(iconName)).size(14).text_color(color ?? t.muted));
}

/** A row of options in one rounded frame; the chosen one is lit. options: [{ value, label }]. */
export function segmented(t, id, options, value, pick) {
  return h_flex().flex_none().p(3).gap(2).rounded(9).bg(t.surface).border_1().border_color(t.border)
    .children(options.map((o, i) => {
      const on = o.value === value;
      return h_flex().id(`${id}-${i}`).h(24).px(12).items_center().rounded(6).cursor_pointer().text_size(12)
        .bg(on ? t.raised : t.surface).text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.font_semibold().border_1().border_color(t.border))
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => pick(o.value, cx))
        .child(o.label);
    }));
}

export const field = (t, state) => Input.new(state).w_full().h(30).px(9).rounded(8).border_1().border_color(t.border)
  .bg(t.background).text_size(12.5).text_color(t.foreground);

export const area = (t, state) => Textarea.new(state).w_full().px(9).py(6).rounded(8).border_1().border_color(t.border)
  .bg(t.background).font_family(mono()).text_size(12).text_color(t.foreground);
