// A popup of `pt` (popups.js) on screen: a dialog over the work area, as `terminal.peek` opens
// one, with the popup's title in a bar of this mod above the terminal. A click beside the dialog
// or the bar's ✕ puts it away; the terminal keeps running and its sidebar line opens it again.
// The dialog closes by itself when the terminal ends.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, openOverlay, props, terminals } from "herdr";
import { machineOf } from "./projects.js";

const BAR = 34;
// Popup address -> the dialog showing it, while this copy of the mod runs.
const showing = new Map();

/** Opens a popup's dialog, in place of one this copy opened for it before. */
export function showPopup(address) {
  const before = showing.get(address);
  if (before) closeOverlay(before);
  showing.set(address, openOverlay({
    kind: "dialog",
    width: 0.8,
    height: 0.8,
    layout: {
      type: "column",
      children: [
        { type: "block", size: { px: BAR }, content: { mod: "wb-side", props: { popupBar: address } } },
        { type: "block", content: { terminal: address } },
      ],
    },
  }));
}

/** The bar on top of a popup's dialog: its title, its machine when it is another one, and ✕. */
export function popupBar(t, address) {
  const term = terminals().find((k) => k.address === address);
  const machine = machineOf(address);
  return h_flex().size_full().px(12).gap(8).items_center().bg(t.surface).border_b(1).border_color(t.border).text_size(12)
    .child(svg("mods/workspace-chrome/terminal.svg").size(14).flex_none().text_color(t.muted))
    .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground)
      .child(term?.labels?.["pt.title"] || address))
    .when(Boolean(machine), (el) => el.child(div().flex_none().text_color(t.dim).child(machine)))
    .child(div().id("popup-close").flex_none().px(8).py(2).rounded(5).text_color(t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => closeOverlay(props()?.overlay))
      .child("✕"));
}
