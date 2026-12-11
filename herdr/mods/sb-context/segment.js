// The look every bottom-bar segment shares: a chip in the bar that opens a popup, and the
// popup's frame. A mod imports only from its own folder, so sb-limits, sb-context and
// sb-machines each hold this file; keep the copies identical.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay } from "herdr";

// The chip: at most 22 px high inside the bar's 28 px row.
export function chip(t, id, children, onClick) {
  return h_flex().id(`${id}-root`).size_full().items_center().px(2)
    .child(h_flex().id(id).h(22).px(8).gap(6).items_center().rounded(6)
      .border(1).border_color(t.border).bg(t.surface).text_size(12).text_color(t.foreground)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .children(children));
}

// A muted word in front of a value, as in "5h 40%".
export const tag = (t, text) => div().text_color(t.muted).child(text);

// Opens `mod` as a popup at the pointer, with `props.popup` set so the mod draws its detail.
export function openPopup(mod, props, width, height) {
  openOverlay({ mod, kind: "popup", props: { ...props, popup: true }, width, height });
}

// The popup's body: a title line, then the rows.
export function popup(t, id, title, rows) {
  return v_flex().id(id).size_full().p(12).gap(8).text_size(12).text_color(t.foreground)
    .child(div().text_size(13).font_semibold().child(title))
    .children(rows);
}

// One line of a popup: a label on the left and values after it.
export function line(t, label, values, color) {
  return h_flex().gap(8).items_center()
    .child(div().w(96).flex_none().truncate().text_color(color ?? t.muted).child(label))
    .children(values);
}
