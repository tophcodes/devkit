// The look every bottom-bar segment shares: a chip in the bar that opens a popup, and the
// popup's frame. A mod imports only from its own folder, so sb-limits, sb-context, sb-machines and
// sb-session each hold this file; keep the copies identical.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay, settings } from "herdr";
import { popupAt } from "./anchor.js";

// Each chip's window bounds from its last press, by element id: a click event carries no position.
const pressed = new Map();

// Makes `el` (id `id`) open a popup on click: `onClick` gets the anchor { bounds, start } that
// openPopup places the popup by. Bounds are undefined for a click from the keyboard.
export function opens(el, id, onClick, start = false) {
  return el.cursor_pointer()
    .on_mouse_down("left", (e) => pressed.set(id, e.bounds))
    .on_click(() => onClick({ bounds: pressed.get(id), start }));
}

// The chip: at most 22 px high inside the bar's 36 px row, at the right end of its block, or at
// the left end with `start`. Flat on the bar's chrome like the rail's buttons: a background only
// under the pointer, and only when it has a popup to open (`onClick`, see `opens`).
export function chip(t, id, children, onClick, start = false) {
  return h_flex().id(`${id}-root`).size_full().min_w(0).items_center().when(!start, (el) => el.justify_end()).px(2)
    .child(h_flex().id(id).h(22).min_w(0).px(8).gap(6).items_center().rounded(6)
      .text_size(12).text_color(t.foreground)
      .when(Boolean(onClick), (el) => opens(el.hover((s) => s.bg(t.hover)), id, onClick, start))
      .children(children));
}

// A muted word in front of a value, as in "5h 40%".
export const tag = (t, text) => div().text_color(t.muted).child(text);

// Opens `mod` as a popup with `props.popup` set so the mod draws its detail: above the bar on
// the chip's edge when `anchor` (from `opens`) has bounds, else at the pointer.
export function openPopup(mod, props, width, height, anchor) {
  const at = popupAt(anchor?.bounds, width, height, Number(settings()?.zoom) || 1, anchor?.start);
  openOverlay({ mod, kind: "popup", props: { ...props, popup: true }, width, height, ...(at ? { at } : {}) });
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
