// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the go-to-file mod of herdr-powertools.
//
// The file finder: a popup that lists the files of the focused space's repository, filters them
// by what is typed (match.js) and opens the chosen one in the workbench's file viewer.
// `mod.open:file-finder` opens it, and the same command closes it again.
//
// The repository is the one the focused terminal is in, else the space's folder, on the space's
// machine. That machine lists the files (list.js). A listing with more files than one reply
// holds is `cut`: typing then asks that machine for the files matching the words, after a short
// pause, and the list here only ranks what comes back. Another machine's first reply is small
// (REMOTE_BYTES), so opening the finder never waits for a long list over a slow link.
//
// Enter opens the file through the file viewer of `mods/remote-links`: link.js and markdown.js
// here are byte-identical copies of that mod's, and `handleLink` is called as for a
// Ctrl-click. Opened files come first on an empty query (recent.js).
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { spaces, focused, theme, props, closeOverlay, exec, shared, setShared, checking } from "herdr";
import * as match from "./match.js";
import * as list from "./list.js";
import * as recent from "./recent.js";
import { handleLink } from "./link.js";

// A row's height, and how many rows show before the list scrolls.
const ROW = 30, TALL = 12;
// How long after the last key the machine is asked, when the listing was cut.
const TYPE_AFTER = 180;
// How long a listing may take.
const TIMEOUT = 10000;
// Another machine's reply stays this small. A search there sends back at most this many files.
// Known limit: a search there returns the first files by name, so a common short word may
// miss the best match until another letter narrows it; ranking candidates on that machine
// first would lift it.
const REMOTE_BYTES = 48 * 1024, REMOTE_MATCHES = 256;
// The field may not be drawn yet when the popup opens: it is given the keyboard again.
const REFOCUS = 600;

const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
const count = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const termsKey = (q) => q.terms.join(" ");
// A space that a piece of text keeps at its ends.
const hard = (text) => text.replace(/ /g, " ");
const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;

// Lists the files under the repository of `cwd` on `on` that match every one of `terms`, as
// list.read() gives them, or { error }.
async function listing(cwd, on, terms) {
  const most = on && terms.length ? REMOTE_MATCHES : list.MOST;
  const { cmd, args } = list.command(terms, { most, bytes: on ? REMOTE_BYTES : list.BYTES });
  let r;
  try { r = await exec(cmd, args, { cwd, on, timeout: TIMEOUT }); }
  catch (e) { return { error: String(e?.message ?? e) }; }
  if (r.code === 127) return { error: `ripgrep (rg) is not installed on ${on ?? "this computer"}` };
  if (r.code !== 0) return { error: r.stderr.trim() || "The files could not be listed" };
  return list.read(r.stdout, most);
}

export default class FileFinder extends View {
  init(_props, cx) {
    // Kept: after an `await`, props() may answer for another copy.
    this.overlay = props()?.overlay;
    this.rows = []; this.total = 0; this.at = 0; this.turn = 0;
    // `ix`: the first listing. `pool`: the machine's reply for `poolKey`, while the listing is cut.
    this.ix = null; this.pool = null; this.poolKey = null; this.cut = false; this.more = false;
    this.error = null; this.loading = false; this.asking = false; this.again = false; this.opening = null;
    this.lately = []; this.late = new Set();
    this.input = InputState.new({ placeholder: "Find a file…" });
    this.input.on("change", (_e, cx) => { this.typed(cx); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.pick(this.rows[this.at], cx));
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input.focus();
    if (checking()) return;
    cx.timer.after(REFOCUS, () => this.input.focus());
    this.from = this.where();
    this.load(cx);
  }

  // The folder to find the repository by, and its machine: the focused terminal's, else the
  // shown space's folder. A terminal block of the layout is no pane; its machine is in its address.
  where() {
    const f = focused(), space = spaces().find((s) => s.active);
    const block = f && f.pane === null && f.terminal?.includes("/") ? f.terminal.split("/")[0] : null;
    return { cwd: f?.cwd || space?.folder || null, on: block ?? space?.machine ?? null };
  }

  load(cx) {
    const { cwd, on } = this.from;
    if (!cwd) { this.error = "There is no folder here to list"; return; }
    this.loading = true;
    cx.spawn(async (cx) => {
      const got = await listing(cwd, on, []);
      this.loading = false;
      if (got.error || !got.root) this.error = got.error ?? "The files could not be listed";
      else {
        this.root = got.root; this.on = on; this.cut = got.cut;
        this.project = recent.key(got.root, on);
        this.lately = recent.recent(shared(recent.RECENT), this.project);
        this.late = new Set(this.lately);
        this.ix = match.index(got.paths);
        this.show();
        // Typed while the files were read.
        if (this.cut && termsKey(match.parse(this.input.value()))) this.ask(cx);
      }
      cx.notify();
    });
  }

  // The rows for what the field says now, from what is at hand.
  show() {
    const q = match.parse(this.input.value());
    // While the machine is asked, its last reply stays what is looked in: one more letter
    // narrows it at once.
    const ix = q.terms.length && this.cut && this.pool ? this.pool : this.ix;
    this.rows = []; this.total = 0;
    if (!ix) return;
    const row = (path, pieces) => {
      const b = path.lastIndexOf("/") + 1;
      return { path, dir: b ? path.slice(0, b - 1) : "", pieces: pieces ?? [{ text: path.slice(b), hit: false }], late: this.late.has(path) };
    };
    if (q.terms.length) {
      const found = match.rank(ix, q.terms, match.SHOWN, this.late);
      this.rows = found.rows.map((i) => row(ix.paths[i], match.pieces(ix, i, q.terms)));
      this.total = found.total;
    } else {
      this.rows = recent.first(ix.paths, this.lately, this.cut, match.SHOWN).map((p) => row(p));
      this.total = ix.paths.length;
    }
  }

  typed(cx) {
    this.at = 0;
    this.scroll.scroll_to_item(0);
    this.show();
    if (!this.ix || !this.cut) return;
    const turn = ++this.turn;
    cx.timer.after(TYPE_AFTER, (cx) => { if (turn === this.turn) this.ask(cx); });
  }

  // The listing was cut: the machine is asked for the files that match what the field says.
  // One question at a time; a newer query waits for it and is asked next, and a reply for an
  // older query never replaces the rows of the latest.
  ask(cx) {
    const q = match.parse(this.input.value()), key = termsKey(q);
    if (!this.cut || !key || this.poolKey === key) return;
    if (this.asking) { this.again = true; return; }
    this.asking = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const got = await listing(this.root, this.on, q.terms);
      this.asking = false;
      const now = termsKey(match.parse(this.input.value()));
      if (now === key) {
        this.error = got.error ?? null;
        if (!got.error) { this.pool = match.index(got.paths); this.poolKey = key; this.more = got.cut; }
        this.show();
        this.at = Math.min(this.at, Math.max(0, this.rows.length - 1));
      }
      if (this.again) { this.again = false; this.ask(cx); }
      cx.notify();
    });
  }

  move(by) {
    const n = this.rows.length;
    if (!n) return;
    this.at = (this.at + by + n) % n;
    this.scroll.scroll_to_item(this.at);
  }

  close() {
    closeOverlay(this.overlay);
  }

  // Opens the file in the file viewer, then closes the finder. The finder stays until the viewer
  // answers: closing it first would cancel the copy from another machine.
  pick(r, cx) {
    if (!r || !this.root || this.opening) return;
    this.opening = r.path;
    setShared(recent.RECENT, recent.remember(shared(recent.RECENT), this.project, r.path));
    const path = under(this.root, r.path);
    cx.notify();
    cx.spawn(async () => {
      await handleLink({
        link: { kind: "file", raw: path, path },
        source: { terminal: "", machine: this.on, cwd: this.root, pane: null, tab: null, space: null },
      });
      this.close();
    });
  }

  // What the line under the list says.
  status(q) {
    if (this.opening) return `Opening ${this.opening}…`;
    if (this.error) return this.error;
    if (this.loading) return "Reading the files…";
    if (!this.ix) return "";
    const where = this.on ?? "this computer";
    if (!q.terms.length) return this.cut ? `More files than listed: type to have ${where} look` : count(this.total, "file", "files");
    if (this.cut && (this.asking || this.poolKey !== termsKey(q))) return "Looking…";
    if (this.cut && this.more) return `Many matches on ${where}. Type more to narrow them.`;
    if (!this.rows.length) return "No file matches";
    return this.total > this.rows.length ? `The best ${num(this.rows.length)} of ${count(this.total, "match", "matches")}` : count(this.total, "match", "matches");
  }

  row(t, r, i, cx) {
    return h_flex()
      .id(`ff-${i}`)
      .flex_none()
      .h(ROW)
      .px(10)
      .gap(10)
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.pick(r, cx))
      .child(h_flex().flex_none().max_w(360).overflow_hidden().text_color(t.foreground)
        .children(r.pieces.map((p) => div().flex_none().whitespace_nowrap().when(p.hit, (d) => d.text_color(t.accent).font_semibold()).child(hard(p.text)))))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(r.dir))
      .when(r.late, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("recent")));
  }

  render(cx) {
    const t = theme(), rows = this.rows, q = match.parse(this.input.value());
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const name = this.root ? `${this.root.split("/").pop() || this.root}${this.on ? ` on ${this.on}` : ""}` : "";
    return v_flex()
      .id("file-finder")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(16)
      .gap(10)
      .bg(t.surface)
      .text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") return this.close();
        if (e.key === "down") this.move(1);
        else if (e.key === "up") this.move(-1);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().flex_none().text_size(15).font_semibold().text_color(t.foreground).child("Find a file"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(name))
        .child(div().id("ff-esc").flex_none().px(6).py(2).rounded(6).text_size(11).text_color(t.muted).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close()).child("Esc")))
      .child(h_flex().h(36).flex_none().px(10).items_center().rounded(10).border_1().border_color(t.accent).bg(t.background)
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground)))
      .when(rows.length > 0, (el) => el.child(v_flex().id("ff-list").flex_none().h(Math.min(rows.length, TALL) * ROW)
        .overflow_y_scrollbar().track_scroll(this.scroll)
        .children(rows.map((r, i) => this.row(t, r, i, cx)))))
      .child(div().flex_none().px(4).truncate().text_size(11).text_color(this.error ? t.blocked : t.muted).child(this.status(q)));
  }
}
