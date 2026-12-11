// The project view picker on top of the right panel (`{ part: "repo-picker" }`): the repository
// the panels Files, Version control and Changes show for the shown session, one of the
// repositories it works in (repo-view.js). It shows the shown one's mark and name; with more
// than one, a click opens a popup of this mod (`{ menu: "repos", space }`) listing them all, and
// a pick there lands in the shared `wb.repoView` for that space.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, focused, openOverlay, panes, props, setShared, shared, spaces, terminals } from "herdr";
import { projects } from "./lookups.js";
import { icon } from "./menus.js";
import { projectMark } from "./spaces.js";
import { REPO_VIEW, SESSION_REPOS, entryKey, sessionRepos, shownRepoOf } from "./repo-view.js";

const ROW = 31;

/** An entry's mark and name: its project's, else a folder icon and its `~` folder. */
function title(t, e, list) {
  const p = e.project ? list.find((x) => x.id === e.project) : null;
  return {
    mark: p ? projectMark(t, p, 18) : h_flex().size(18).flex_none().items_center().justify_center().text_color(t.muted).child(icon("folder", 15)),
    name: p?.name ?? e.label ?? e.folder,
  };
}

function shownOf(space) {
  return shownRepoOf({ space, published: shared(SESSION_REPOS), picks: shared(REPO_VIEW), focused: focused(), terminals: terminals(), panes: panes() });
}

export class RepoPicker {
  render(t) {
    const space = spaces().find((s) => s.active);
    const entries = space ? sessionRepos(shared(SESSION_REPOS), space.id) : [];
    const shown = shownOf(space);
    const row = h_flex().id("repo-picker").size_full().px(12).gap(8).items_center().text_size(12.5)
      .text_color(t.foreground).border_b(1).border_color(t.border);
    if (!shown) return row.child(div().text_color(t.dim).child("No repository"));
    const { mark, name } = title(t, shown, projects());
    const many = entries.length > 1;
    return row
      .when(many, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => openOverlay({ mod: "wb-side", kind: "popup", width: 280,
          height: Math.min(entries.length, 9) * ROW + 10, props: { menu: "repos", space: space.id } })))
      .child(mark)
      .child(div().flex_none().font_medium().child(name))
      .child(div().flex_1().min_w(0).truncate().text_right().text_color(t.dim).child(shown.label ?? ""))
      .when(many, (el) => el.child(icon("chevron-down", 12).text_color(t.dim)));
  }
}

export class RepoMenu {
  constructor(options, cx) {
    this.space = options.space;
    this.at = -1;
    this.focus = cx.focus_handle();
    this.focus.focus();
  }

  choose(e) {
    const picks = shared(REPO_VIEW);
    setShared(REPO_VIEW, { ...(picks && typeof picks === "object" ? picks : {}), [this.space]: entryKey(e) });
    closeOverlay(props().overlay);
  }

  render(t) {
    const space = spaces().find((s) => s.id === this.space);
    const entries = space ? sessionRepos(shared(SESSION_REPOS), space.id) : [];
    const shown = shownOf(space);
    const list = projects();
    if (this.at < 0) this.at = Math.max(0, entries.indexOf(shown));
    return v_flex().id("repo-menu").track_focus(this.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(entries.length > 9, (el) => el.h(9 * ROW).overflow_y_scrollbar())
      .on_key_down((e, cx) => {
        const n = entries.length;
        if (e.key === "escape") closeOverlay(props().overlay);
        else if ((e.key === "up" || e.key === "down") && n) this.at = (this.at + (e.key === "down" ? 1 : n - 1)) % n;
        else if (e.key === "enter" && entries[this.at]) this.choose(entries[this.at]);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(entries.map((e, i) => {
        const { mark, name } = title(t, e, list);
        return h_flex().id(`repo-${i}`).h(ROW).flex_none().px(8).gap(9).rounded(7).items_center().cursor_pointer()
          .text_color(t.foreground).when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click(() => this.choose(e))
          .child(mark)
          .child(div().flex_none().child(name))
          .child(div().flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.dim).child(e.label ?? ""))
          .when(e === shown, (el) => el.child(icon("check", 14)));
      }));
  }
}
