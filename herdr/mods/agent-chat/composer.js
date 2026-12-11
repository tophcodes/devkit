// Copyright (c) 2026 Minchen Lee
// Licensed under the MIT License; the full text is in LICENSES/MIT.txt.
// Modified from the flockbook herdr-app mod.
//
// The box under the chat. Enter sends the text as one user message, Shift+Enter starts a new line.
import { div } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";

// Enter in the box puts a new line at the cursor (over a selection) before it reports the submit, so in the
// middle of the text that line went out. `before` is the text just before the key: when `now` is `before` with
// one span turned into "\n", the text to send is `before`. Anything else is sent as it is.
export function withoutEnter(now, before) {
  if (typeof before !== "string" || now === before) return now;
  let i = 0;
  while (i < now.length && i < before.length && now[i] === before[i]) i++;
  let j = 0;
  while (j < now.length - i && j < before.length - i && now[now.length - 1 - j] === before[before.length - 1 - j]) j++;
  return now.slice(i, now.length - j) === "\n" ? before : now;
}

export class Composer {
  // `send(text, cx)` resolves true when the text reached the session's stdin.
  constructor(send) {
    this.send = send;
    this.input = TextareaState.new({ placeholder: "Message Claude", rows: 1 });
    this.input.set_auto_grow(1, 8);
    // The last two values: the text before a key, for withoutEnter.
    this.typed = ["", ""];
    this.input.on("change", (_e, cx) => {
      this.typed = [this.typed[1], this.input.value()];
      cx.notify();
    });
    // On Shift+Enter the box puts the new line in itself; the submit only reports it.
    this.input.on("submit", (e, cx) => {
      if (e?.shift) return;
      cx.spawn((cx) => this.submit(cx));
    });
    this.sending = false;
    this.note = null;
  }

  setText(v) {
    this.input.set_value(v);
    this.typed = [v, v];
  }

  async submit(cx) {
    if (this.sending) return;
    const now = this.input.value();
    const text = withoutEnter(now, now === this.typed[1] ? this.typed[0] : this.typed[1]).replace(/\s+$/, "");
    if (!text.trim()) { this.setText(""); return; }
    this.sending = true;
    this.note = null;
    this.setText("");
    cx.notify();
    try {
      if (!(await this.send(text, cx))) {
        if (!this.input.value()) this.setText(text);
        this.note = "The message did not reach the session.";
      }
    } finally {
      this.sending = false;
      cx.notify();
    }
  }

  render(t, { disabled = false } = {}) {
    const empty = !this.input.value().trim();
    const off = empty || this.sending || disabled;
    return v_flex().id("composer").w_full().px(16).pb(14).pt(6).gap(6).items_center()
      .child(h_flex().id("box").w_full().max_w(800).rounded(16).bg(t.surface).border(1).border_color(t.border)
        .px(12).py(8).gap(8).items_end()
        .child(div().flex_1().min_w(0).child(Textarea.new(this.input).w_full()))
        .child(div().id("send").h(28).px(12).flex_none().flex().items_center().justify_center().rounded(14)
          .text_size(13).bg(off ? t.chrome : t.accent).text_color(off ? t.muted : t.accent_foreground)
          .when(!off, (el) => el.cursor_pointer())
          .on_click((_e, cx) => { if (!off) cx.spawn((cx) => this.submit(cx)); })
          .child(this.sending ? div().frames(["·  ", "·· ", "···"], 300) : "Send")))
      .when(Boolean(this.note), (el) => el.child(div().w_full().max_w(800).text_size(12).text_color(t.blocked).child(this.note)));
  }
}
