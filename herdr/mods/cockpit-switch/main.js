// The Files | History switch above the cockpit column's stack `cockpit-panel`: one pill per child,
// the shown one filled. A click selects that child; the stack remembers it across restarts.
import { View } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout } from "herdr";

const STACK = "cockpit-panel";
const ITEMS = [
  { child: "cockpit-files", label: "Files" },
  { child: "jj-history", label: "History" },
];

function stackActive(node) {
  if (!node || typeof node !== "object") return null;
  if (node.id === STACK && node.type === "stack") return node.active ?? node.children?.[0]?.id ?? null;
  for (const c of node.children ?? []) {
    const found = stackActive(c);
    if (found) return found;
  }
  return null;
}

export default class CockpitSwitch extends View {
  init() {
    this.shown = null; // the child this switch last selected, for when layout() lacks the stack
  }

  render() {
    const t = theme();
    const on = stackActive(layout()) ?? this.shown ?? ITEMS[0].child;
    const pill = ({ child, label }) => {
      const active = on === child;
      return h_flex().id(`panel-${child}`).flex_1().h(24).items_center().justify_center().rounded(12)
        .text_size(12.5).font_weight(active ? 600 : 500)
        .bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.muted)
        .when(!active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_click(() => {
          this.shown = child;
          run("layout.select", { stack: STACK, child });
        })
        .child(label);
    };
    return h_flex().id("root").size_full().px(8).items_center().bg(t.background)
      .child(h_flex().w_full().h(30).px(3).gap(2).items_center().rounded(15).bg(t.chrome).border(1).border_color(t.border)
        .children(ITEMS.map(pill)));
  }
}
