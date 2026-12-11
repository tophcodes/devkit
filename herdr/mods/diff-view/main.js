// A read-only diff in an overlay: what changed in a repository between two revisions, one
// file under the other, with syntax colours and the changed words marked.
//
// Props: { on, root, from, to, path, title }
//   on     the machine the repository lives on, null for this one
//   root   the repository root on that machine
//   from   the commit the diff starts at
//   to     the commit it ends at; null is the working copy (for jj as of its last snapshot)
//   path   one file relative to root; null shows every file of the range
//   title  the text of the overlay's header
// Open it with openOverlay({ mod: "diff-view", kind: "dialog", width: 0.85, height: 0.85, props }).
// Esc or the close button closes it. W toggles line wrapping.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { closeOverlay, exec, props, settings, theme } from "herdr";
import * as diff from "./diff.js";
import * as patch from "./patch.js";
import * as syntax from "./syntax.js";
import * as wrap from "./wrap.js";

// The text size is the terminals', else BASE; a character's width, a row's height and a line
// number's room grow with it from what they are at 12 px.
const BASE = 12, SIGN = 16;
const metrics = () => {
  const size = Number(settings()?.font_size) || BASE;
  return { size, char: size * (7.23 / 12), row: Math.round(size * (20 / 12)), number: Math.round(size * (44 / 12)) };
};
const MARK = { A: "ansi2", M: "ansi4", D: "ansi1", R: "ansi8" };
const toneColor = { keyword: "ansi5", string: "ansi2", number: "ansi6", comment: "muted" };
// How much word comparing one diff gets (the lengths of two lines, multiplied, summed), and how
// many characters get syntax colours.
const WORDS = 6000000, COLOR_CHARS = 18000;
const HEADER = 36;
// A space the text element can't drop at the start or the end of a piece of a line.
const hard = (text) => text.replace(/ /g, " ");
// Theme colours with an alpha suffix: a line's background and its marked words.
const tint = (kind, t) => (kind === "+" ? `${t.ansi2}40` : kind === "-" ? `${t.ansi1}40` : null);

/** Display rows for every file of a diff's output: a file header, then its hunks and lines, or
 *  a note when there are no lines to show. */
function rowsOf(text) {
  const rows = [];
  let words = WORDS, colors = COLOR_CHARS;
  for (const f of patch.files(text)) {
    const d = diff.parse(f.text);
    rows.push({ kind: "file", ...f, ...diff.counts(d) });
    const note = d.conflict ? "A file in conflict: there is no two-sided diff to show"
      : d.binary ? "A binary file: there are no lines to compare"
      : !d.hunks.length ? "No lines changed (only the file's mode, a rename, or it is empty)" : null;
    if (note) { rows.push({ kind: "note", note }); continue; }
    const grammar = syntax.language(f.path);
    for (const row of diff.unified(d)) {
      if (typeof row.text === "string") {
        let marks = null, spans = [];
        if (row.pair != null) {
          words -= Math.min(row.text.length, 600) * Math.min(row.pair.length, 600);
          if (words >= 0) marks = diff.words(row.text, row.pair);
        }
        if (grammar && row.text.length <= 400 && row.text.length <= colors) {
          colors -= row.text.length;
          spans = syntax.spans(row.text, grammar);
        }
        row.pieces = syntax.colorPieces(row.text, marks, spans);
      }
      rows.push(row);
    }
    if (d.cut) rows.push({ kind: "note", note: `Only the first ${diff.MOST} lines of this file are shown` });
  }
  return rows;
}

export default class DiffView extends View {
  init(_props, cx) {
    this.rows = null;
    this.error = null;
    this.wrap = true;
    this.size = null;
    this.plan = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
    const p = props() ?? {};
    if (!p.root || !p.from) {
      this.error = "No repository or start commit given";
      return;
    }
    cx.spawn(async (cx) => {
      try {
        const c = patch.command(p);
        const r = await exec(c.cmd, c.args, { on: p.on ?? null, timeout: 60000 });
        if (r.code !== 0) throw new Error((r.stderr || `exit ${r.code}`).trim().split("\n")[0]);
        this.rows = rowsOf(r.stdout);
        this.widest = this.rows.reduce((n, row) => (typeof row.text === "string" ? wrap.widen(n, row.text) : n), 0);
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  // The wrapped layout for the current width, kept until the rows or the width change.
  // Ceiling: it is built in one go while drawing; a diff of many thousand lines stalls one frame.
  wrapPlan(m) {
    if (!this.wrap || !this.size || !this.rows) return null;
    const room = this.size.width / (settings()?.zoom || 1) - 2;
    const columns = Math.max(2, Math.floor((room - m.number * 2 - SIGN - 10) / m.char));
    if (this.plan?.columns === columns && this.plan.rows === this.rows) return this.plan.plan;
    const plan = { starts: [0], ends: [] };
    // Only diff lines wrap. A file row carries its whole patch as `text`, which would otherwise
    // count as many visual rows and repeat the file header for each.
    for (const row of this.rows) wrap.appendRow(plan, row.kind === "file" ? { text: "" } : row, false, columns);
    this.plan = { columns, rows: this.rows, plan };
    return plan;
  }

  text(row, t, part, ends) {
    if (part > 0 && (!ends || part >= ends.length)) return div();
    const start = ends?.[part - 1] ?? 0, end = ends?.[part] ?? row.text.length;
    let pieces = row.pieces;
    if (!pieces) return div().flex_none().whitespace_nowrap().child(hard(row.text.slice(start, end)) || " ");
    if (ends) pieces = wrap.clipPieces(pieces, start, end);
    const strong = row.kind === "+" ? `${t.ansi2}50` : `${t.ansi1}50`;
    return h_flex().flex_none().children(pieces.map((p) => div().flex_none().whitespace_nowrap()
      .when(Boolean(p.tone), (e) => e.text_color(t[toneColor[p.tone]]))
      .when(p.marked, (e) => e.bg(strong).rounded(2)).child(hard(p.text))));
  }

  number(n, t, m) {
    return div().w(m.number).flex_none().pr(8).text_right().text_color(t.dim).child(n === undefined || n === null ? "" : String(n));
  }

  row(row, t, m, part, ends) {
    const base = h_flex().w_full().h(m.row).flex_none().items_center();
    if (row.kind === "file") {
      return base.px(10).gap(8).bg(t.raised).border_t(1).border_color(t.border).font_family(".SystemUIFont").text_size(12)
        .child(div().flex_none().font_semibold().text_color(t[MARK[row.mark]]).child(row.mark))
        .child(div().flex_1().min_w(0).truncate().child(row.from ? `${row.from} → ${row.path}` : row.path))
        .child(div().flex_none().text_color(t.ansi2).child(`+${row.add}`))
        .child(div().flex_none().text_color(t.ansi1).child(`−${row.del}`));
    }
    if (row.kind === "note") return base.px(10).font_family(".SystemUIFont").text_size(11).text_color(t.dim).child(row.note);
    if (row.kind === "hunk") {
      return base.px(10).gap(8).bg(t.surface).text_size(11)
        .child(div().flex_none().text_color(t.dim).child(`@@ ${row.old} → ${row.next}`))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(hard(row.note || "")));
    }
    const bg = tint(row.kind, t);
    return base.when(Boolean(bg), (e) => e.bg(bg))
      .child(this.number(part ? null : row.old, t, m)).child(this.number(part ? null : row.next, t, m))
      .child(div().w(SIGN).flex_none().text_color(row.kind === "+" ? t.ansi2 : row.kind === "-" ? t.ansi1 : t.dim)
        .child(part || row.kind === " " ? "" : row.kind === "-" ? "−" : "+"))
      .child(this.text(row, t, part, ends));
  }

  body(t, m) {
    const say = (text) => div().p(16).text_color(t.dim).font_family(".SystemUIFont").child(text);
    if (this.error) return say(this.error);
    if (!this.rows) return say("Reading the diff…");
    if (!this.rows.length) return say("Nothing changed in this range");
    const rows = this.rows, plan = this.wrapPlan(m);
    const index = (i) => (plan ? wrap.logicalRow(plan.starts, i) : i);
    const count = plan?.starts[rows.length] ?? rows.length;
    const lines = v_virtual_list("dv-rows", count, m.row, (i) => `${index(i)}:${i}`, (range) => {
      const out = [];
      for (let i = range.start; i < range.end; i++) {
        const n = index(i), part = plan ? i - plan.starts[n] : 0;
        out.push(this.row(rows[n], t, m, part, plan?.ends[n]?.[0]));
      }
      return out;
    }).size_full();
    const textWidth = (this.widest + 2) * m.char;
    return div().flex_1().min_h(0).relative()
      .child(this.wrap ? lines : div().id("dv-x").size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(m.number * 2 + SIGN + textWidth).h_full().child(lines)))
      .child(Scrollbar.vertical("dv-rows").viewport_from_layout().absolute().inset_0());
  }

  toggleWrap(cx) {
    this.wrap = !this.wrap;
    cx.notify();
  }

  render() {
    const t = theme(), m = metrics(), p = props() ?? {};
    const files = this.rows?.filter((r) => r.kind === "file") ?? [];
    const button = (id, label, on, click) => div().id(id).flex_none().px(8).h(24).flex().items_center().rounded(6)
      .cursor_pointer().border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.surface)
      .hover((s) => s.bg(t.hover)).on_click(click).child(label);
    return v_flex().id("diff-view").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .track_focus(this.handle)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .on_key_down((e, cx) => {
        const mods = e.modifiers ?? {};
        if (mods.control || mods.alt || mods.platform || e.key !== "w") return;
        this.toggleWrap(cx);
        cx.stop_propagation();
      })
      .child(h_flex().flex_none().h(HEADER).px(12).gap(8).items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .font_family(".SystemUIFont").text_size(13)
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(p.title ?? p.path ?? "Diff"))
        .when(files.length > 1, (e) => e.child(div().flex_none().text_size(12).text_color(t.dim).child(`${files.length} files`)))
        .child(button("dv-wrap", "Wrap", this.wrap, (_e, cx) => this.toggleWrap(cx)).text_size(12))
        .child(button("dv-close", "✕", false, () => closeOverlay(p.overlay))))
      .child(v_flex().flex_1().min_h(0).font_family(settings()?.font_family ?? "JetBrains Mono").text_size(m.size)
        .child(this.body(t, m)));
  }
}
