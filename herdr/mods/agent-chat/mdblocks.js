// Copyright (c) 2026 Minchen Lee
// Licensed under the MIT License; the full text is in LICENSES/MIT.txt.
// Modified from the flockbook herdr-app mod.
//
// Markdown with our own code boxes and tables: herdr's TextView draws them square and takes no CSS,
// so the text is split into blocks (blocks.js, the same split estimate.js counts); code fences and tables
// are drawn here (rounded), the rest stays TextView markdown.
import { div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { colWidths } from "./estimate.js";
import { splitBlocks } from "./blocks.js";

// The block as one markdown paragraph, so a drag selects across its lines: every ASCII punctuation
// escaped (drawn as text, not markup), leading spaces as no-break spaces (markdown drops them), tabs
// as 4, an empty line as one no-break space (else the paragraph ends), lines joined by hard breaks.
const NBSP = " ";
const PUNCT = /[!-/:-@[-`{-~]/;
export function codeMarkdown(text) {
  const out = [];
  String(text ?? "").split("\n").forEach((raw, n) => {
    if (n) out.push("\\\n");
    const l = raw.replace(/\r$/, "");
    let lead = true;
    for (const c of l) {
      if (c === " " || c === "\t") {
        out.push((lead ? NBSP : " ").repeat(c === "\t" ? 4 : 1));
        continue;
      }
      lead = false;
      if (PUNCT.test(c)) out.push("\\");
      out.push(c);
    }
    if (!l.length) out.push(NBSP);
  });
  return out.join("");
}

function codeBox(key, b, t) {
  return v_flex().w_full().my(6).px(14).py(10).rounded(12).bg(t.surface).border(1).border_color(t.border)
    .font_family("monospace").text_size(13).text_color(t.foreground)
    .child(TextView.markdown(key, codeMarkdown(b.text)).selectable(true));
}

// Cells get a fixed width: a TextView in a flexible cell keeps its full one-line width and spills
// out of the table. Widths follow the content (colWidths); estimate.js guesses the row heights from
// the same widths.
function table(id, b, t, width) {
  const n = Math.max(b.head.length, ...b.rows.map((r) => r.length));
  const ws = colWidths(width, [b.head, ...b.rows], n);
  const cell = (key, text, c, head) => div().w(ws[c]).flex_none().overflow_hidden().px(12).py(8)
    .when(b.align[c] === "right", (el) => el.text_right()).when(b.align[c] === "center", (el) => el.text_center())
    .when(head, (el) => el.font_semibold())
    .child(TextView.markdown(key, text ?? "").selectable(true));
  const row = (cells, r, head) => h_flex().w_full().items_start()
    .when(head, (el) => el.bg(t.surface).rounded_t(11))
    .when(!head, (el) => el.border_t(1).border_color(t.border))
    .children(Array.from({ length: n }, (_v, c) => cell(`${id}-c${r}-${c}`, cells[c], c, head)));
  return v_flex().w_full().my(6).rounded(12).border(1).border_color(t.border).text_size(13.5).overflow_hidden()
    .child(row(b.head, "h", true))
    .children(b.rows.map((r, i) => row(r, i, false)));
}

// The whole text: one element. `id` keeps the TextView ids unique per row; `width` is the text's
// width in px (tables need it). A text block's id is always md-<id>-<i>, one block or many: a message that
// grows a code box while the agent writes keeps its first view (and the selection in it).
export function markdownView(id, text, t, width) {
  const blocks = splitBlocks(String(text ?? ""));
  const prose = (key, b) => TextView.markdown(key, b.text).selectable(true);
  if (blocks.length === 1 && blocks[0].k === "md") return prose(`md-${id}-0`, blocks[0]);
  return v_flex().w_full().children(blocks.map((b, i) =>
    b.k === "code" ? codeBox(`md-${id}-k${i}`, b, t)
      : b.k === "table" ? table(`md-${id}-t${i}`, b, t, width)
        : prose(`md-${id}-${i}`, b)));
}
