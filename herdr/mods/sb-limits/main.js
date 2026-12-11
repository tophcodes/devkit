// Bottom-bar segment: Claude Code's 5 hour and weekly windows, from the newest `claude.limits`
// label of any agent (limits.js), drawn as the usage-limits mod draws them (view.js, ui.js). A
// click opens the popup, the same mod with `popup` set: per window its usage, pace tick, percent
// and time to reset, and which terminal the value came from and how old it is.
import { View } from "gpui-kit";
import { props, terminals, theme } from "herdr";
import { observe, newest } from "./limits.js";
import { barModel, cardModel, chooseDensity } from "./view.js";
import { barGroup, limitsPanel } from "./ui.js";
import { chip, openPopup } from "./segment.js";

// What the mod has seen of each terminal's label. Module scope is shared by the bar's copy and
// the popup's, so the popup knows when the bar saw a value change.
const seen = new Map();

// Redraws once a minute, so the times to reset and the ages stay current.
const TICK_MS = 60 * 1000;
// The chip's side padding and its block's: the room the group gets is the block's width less these.
const CHIP_PADDING_W = 20;
const POPUP_W = 340;

const nowS = () => Math.floor(Date.now() / 1000);

export default class Limits extends View {
  init(_props, cx) {
    this.width = 0;
    cx.timer.every(TICK_MS, (next) => next.notify());
  }

  render() {
    const t = theme();
    observe(seen, terminals(), Date.now());
    const cur = newest(seen);
    if (props()?.popup) return limitsPanel(cardModel(cur, nowS()), t);
    const model = barModel(cur, nowS());
    const room = this.width ? this.width - CHIP_PADDING_W : Infinity;
    const expired = model.segments.filter((s) => s.expired).length;
    return chip(t, "sb-limits", [barGroup(model, chooseDensity(model, room), t)],
      (anchor) => openPopup("sb-limits", {}, POPUP_W, cur ? 100 + 17 * expired : 50, anchor))
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      });
  }
}
