// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Minchen Lee
// The capsule and its pills are modified from the top bar of Flockbook's herdr-app mod
// (https://github.com/minchenlee/flockbook, mods/flockbook/top.js).
//
// The bar above the stack `center`: the Agent | Board switch at its centre and, where the system
// draws no window buttons, the window buttons at its right end.
//
// It also decides which child the stack shows. A space opens on its override from shared state
// `board.override`, else on Board when its folder holds `openspec/` (checked with `test -d` on the
// space's machine), else on Agent. The bar selects that child when the shown space, its override or
// its check result changes, and at no other time: a jump to the cockpit from another mod stays
// until then. The switch and the key command `wb-topbar.toggle` set the override.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, theme, run, shared, setShared, layout, window, settings, exec, nextCommand, checking } from "herdr";
import { STACK, CHILD, OVERRIDE, wantedView, stackActive, viewOf } from "./view.js";

const LABEL = { agent: "Agent", board: "Board" };
const WIN = "mods/wb-topbar";

export default class TopBar extends View {
  init(_props, cx) {
    this.spec = {}; // space id -> true | false; absent while unknown
    this.asking = new Set();
    this.applied = null; // "<space>:<view>" this bar last selected
    this.shown = null; // the view this bar last selected, for when layout() lacks the stack
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "toggle") this.toggle();
        cx.notify();
      }
    });
  }

  // Whether the space's folder holds `openspec/`, asked once per space on its own machine.
  // A machine that cannot be reached counts as no.
  ask(space, cx) {
    if (this.asking.has(space.id) || checking()) return;
    this.asking.add(space.id);
    cx.spawn(async (cx) => {
      let found = false;
      try {
        const r = await exec("test", ["-d", "openspec"], { cwd: space.folder || undefined, on: space.machine, timeout: 10000 });
        found = r.code === 0;
      } catch {}
      this.spec[space.id] = found;
      cx.notify();
    });
  }

  current() {
    return viewOf(stackActive(layout(), STACK)) ?? this.shown;
  }

  select(view) {
    this.shown = view;
    run("layout.select", { stack: STACK, child: CHILD[view] });
  }

  choose(view) {
    const space = spaces().find((s) => s.active);
    if (!space) return;
    setShared(OVERRIDE, { ...(shared(OVERRIDE) ?? {}), [space.id]: view });
    this.applied = `${space.id}:${view}`;
    this.select(view);
  }

  toggle() {
    this.choose(this.current() === "board" ? "agent" : "board");
  }

  // Selects the space's view when what decides it changed since the last selection.
  sync(space, cx) {
    if (!space) return;
    if (!(space.id in this.spec)) this.ask(space, cx);
    const view = wantedView(shared(OVERRIDE), space.id, this.spec[space.id]);
    if (!view) return;
    const key = `${space.id}:${view}`;
    if (key === this.applied) return;
    this.applied = key;
    if (!checking() && this.current() !== view) this.select(view);
  }

  render(cx) {
    const t = theme();
    const w = window();
    const space = spaces().find((s) => s.active);
    this.sync(space, cx);
    const on = this.current();
    const stop = (_e, cx) => cx.stop_propagation();

    const pill = (view) => {
      const active = on === view;
      return h_flex().id(`view-${view}`).h(28).px(16).items_center().justify_center().flex_none().rounded(14)
        .text_size(13).font_weight(active ? 600 : 500)
        .bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.muted)
        .when(!active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_mouse_down("left", stop)
        .on_click(() => this.choose(view))
        .child(LABEL[view]);
    };
    const capsule = h_flex().id("view-switch").h(36).px(3).gap(2).items_center().flex_none().rounded(18)
      .bg(t.chrome).border(1).border_color(t.border).shadow_sm()
      .when(Boolean(space), (el) => el.child(pill("agent")).child(pill("board")));

    const button = (id, label, action) => div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(14)
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const windows = w?.platform === "windows";
    const buttons = h_flex().gap(2).items_center()
      .child(button("minimize", windows ? svg(`${WIN}/win-min.svg`).size(16) : "−", () => run("window.minimize")))
      .child(button("maximize", windows ? svg(`${WIN}/${w?.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
      .child(button("close-window", windows ? svg(`${WIN}/win-close.svg`).size(16) : "×", () => run("window.close")));

    // macOS draws its window buttons over the layout; with the sidebar hidden they sit over this bar.
    const root = layout();
    const sidebar = findNode(root, "sidebar");
    const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights && sidebar?.hidden
      ? (root.traffic_lights[0] + 64) / settings().zoom
      : 12;

    return h_flex().id("root").size_full().pl(lights).pr(8).items_center().bg(t.canvas)
      .child(div().flex_1())
      .child(capsule)
      .child(h_flex().flex_1().justify_end().when(Boolean(w?.buttons), (el) => el.child(buttons)));
  }
}

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const found = findNode(c, id);
    if (found) return found;
  }
  return null;
}
