// Bottom-bar segment: the shown session. The chip reads "name · repos · ~/pwd": the shown space's
// name, the repositories of its muster session and the folder its agent works in (session.js).
// A click opens the popup, the same mod with `popup` set, with the session's bookmark, creation
// time, folder and workspaces. A space outside muster shows its name and folder.
//
// `muster ls --json` runs on the space's machine, at most once at a time per machine: when the
// shown space changes and every minute while the window is active. The answers live in module
// scope, which the bar's copy and the popup's share.
import { View, div } from "gpui-kit";
import { agents, checking, exec, focused, panes, props, spaces, terminals, theme, window } from "herdr";
import { place, parseSessions, findSession, base, tildify, summary } from "./session.js";
import { shownAgent } from "./agent.js";
import { span, clock } from "./format.js";
import { chip, openPopup, popup, line } from "./segment.js";

const REFRESH_MS = 60000;
const TIMEOUT_MS = 15000;
const ROW_H = 24;

// Machine key ("" for this computer) -> { sessions, error, at, busy }.
const cache = new Map();

/** The shown session as the segment draws it, or null without a shown space. */
function current() {
  const space = spaces().find((s) => s.active);
  if (!space) return null;
  const ts = terminals();
  const ps = panes();
  const agent = shownAgent(space, agents(), focused(), ts);
  const folderLabel = agent ? ts.find((t) => t.address === agent.address)?.labels?.["herdr.folder"] : null;
  const pwd = (agent && ps.find((p) => p.pane === agent.pane)?.cwd) || folderLabel || place(space, ps);
  const key = space.machine ?? "";
  const entry = cache.get(key);
  return { space, agent, pwd, key, entry, session: findSession(entry?.sessions, folderLabel || pwd) };
}

export default class Session extends View {
  init(_p, cx) {
    this.shown = null;
    if (checking() || props()?.popup) return;
    cx.timer.every(1000, (cx) => this.tick(cx));
    this.tick(cx);
  }

  tick(cx) {
    if (!window()?.active) return;
    const c = current();
    if (!c) return;
    const changed = c.space.id !== this.shown;
    this.shown = c.space.id;
    if (c.entry?.busy || (!changed && c.entry && Date.now() - c.entry.at < REFRESH_MS)) return;
    cache.set(c.key, { ...c.entry, busy: true });
    cx.spawn(async (cx) => {
      let sessions = [], error = null;
      try {
        const r = await exec("muster", ["ls", "--json"], { on: c.key || null, timeout: TIMEOUT_MS });
        if (r.code !== 0) throw new Error((r.stderr || "").trim() || `muster ls exited with ${r.code}`);
        sessions = parseSessions(r.stdout);
      } catch (e) {
        error = String(e?.message ?? e).slice(0, 200);
      }
      cache.set(c.key, { sessions, error, at: Date.now(), busy: false });
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const c = current();
    return props()?.popup ? this.detail(t, c) : this.bar(t, c);
  }

  bar(t, c) {
    if (!c) return div().id("sb-session-root").size_0();
    const { name, rest } = summary(c.space.name, c.session, c.pwd);
    const rows = 3 + (c.session ? 3 + c.session.workspaces.length : 1);
    return chip(t, "sb-session", [
      div().flex_none().child(name),
      rest && div().min_w(0).truncate().text_color(t.muted).child(rest),
    ].filter(Boolean), (anchor) => openPopup("sb-session", {}, 440, 48 + rows * ROW_H, anchor), true);
  }

  detail(t, c) {
    if (!c) return popup(t, "sb-session-popup", "Session", [div().text_color(t.muted).child("No space is shown.")]);
    const value = (text, color) => div().min_w(0).truncate().text_color(color ?? t.foreground).child(text);
    const s = c.session;
    const rows = [
      line(t, "Name", [value(c.space.name)]),
      line(t, "Folder", [value(tildify(c.pwd) || "—")]),
      line(t, "Machine", [value(c.space.machine ?? "this computer")]),
    ];
    if (s) {
      rows.push(
        line(t, "Bookmark", [value(s.bookmark)]),
        line(t, "Created", [value(s.created ? `${clock(s.created, Date.now())}, ${span(Date.now() - s.created * 1000)} ago` : "—")]),
        line(t, "Session folder", [value(tildify(s.dir))]),
        ...s.workspaces.map((w) => line(t, base(w.repo), [
          div().w(56).flex_none().text_color(w.state === "clean" ? t.muted : t.foreground).child(w.state ?? ""),
          value(tildify(w.path), t.muted),
        ], t.foreground)),
      );
    } else {
      const why = !c.entry || c.entry.busy ? "Reading muster's sessions…"
        : c.entry.error ? `muster: ${c.entry.error}` : "Outside muster.";
      rows.push(div().text_color(t.muted).child(why));
    }
    return popup(t, "sb-session-popup", c.agent ? `Session of ${c.agent.address}` : "Session", rows);
  }
}
