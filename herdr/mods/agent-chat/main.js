// Copyright (c) 2026 Minchen Lee
// Licensed under the MIT License; the full text is in LICENSES/MIT.txt.
// Modified from the flockbook herdr-app mod.
//
// A headless Claude Code session as a conversation: bubbles, tool calls as chips, a box to write in.
//
// Props:
// - `session`: the session's key. A view finds a live terminal labelled with it and reads that
//   session; without one it starts the session. Default: the tab the view opens in, one chat a tab.
// - `space`, `tab`: where the session's terminal belongs. Default: the focused space and tab.
// - `folder`: where the session starts. Default: the space's folder.
// - `fixture`: the name of a capture in fixtures/ to show instead of a session (no session starts).
//
// The session runs relay.sh in a herdr-core terminal on the space's machine (session.js). The view
// reads its stdout from a file there with a long-polling `exec` and writes its stdin through a pipe.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { theme, props, focused, spaces, terminals, checking, settings, exec, hc, run, appHome, readTextFile, nextCommand, setShared } from "herdr";
import { emptyChat, applyLine, markSent, unmarkSent, toolSummary, toolDetail, openPrompts, answerPrompt, imagePaths } from "./model.js";
import { READ, WRITE, SESSION_LABEL, DIR_LABEL, runArgs, takeLines, userMessage, promptAnswer, contextRequest, contextRequestId, qualify, sessionKey, sessionDir } from "./session.js";
import { GUTTER, columnWidth, rowHeight } from "./estimate.js";
import { ROW_PAD_Y, BUBBLE_PAD_X, BUBBLE_PAD_Y, bubbleWidth, bubbleTextWidth, CHIP_H, CHIP_PAD_Y, CHIP_GAP, OPEN_INDENT, STATUS_H, CARD_ROW_H, IMAGE_H, IMAGE_GAP } from "./metrics.js";
import { markdownView } from "./mdblocks.js";
import { Composer } from "./composer.js";
import { cachedImage } from "./link.js";

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const appZoom = () => { const z = Number(settings()?.zoom); return z > 0 ? z : 1; };
// The row the list shows under the last one while the session works and writes no text.
const WORKING = { id: "~working", k: "working" };

export default class AgentChat extends View {
  init(p, cx) {
    this.chat = emptyChat();
    this.scroll = VirtualListScrollHandle.new();
    this.open = new Set();
    this.heights = new WeakMap();
    // Image path → { loading } , { src } or { error }.
    this.images = new Map();
    this.width = 0;
    this.follow = true;
    this.offset = 0;
    this.problem = null;
    this.writes = Promise.resolve();
    this.composer = new Composer((text, cx) => this.send(text, cx));
    const f = focused();
    this.spaceId = p?.space ?? f?.space ?? null;
    this.tab = p?.tab ?? f?.tab ?? null;
    this.key = sessionKey(p?.session ?? this.tab);
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "focus") this.composer.input.focus();
        cx.notify();
      }
    });
    if (p?.fixture) cx.spawn((cx) => this.showFixture(p.fixture, cx));
    else if (!checking()) cx.spawn((cx) => this.attach(cx));
  }

  async showFixture(name, cx) {
    const text = await readTextFile(`${appHome()}/mods/agent-chat/fixtures/${sessionKey(name)}.jsonl`);
    if (text == null) { this.problem = `No fixture named ${name}.`; cx.notify(); return; }
    for (const line of text.split("\n")) applyLine(this.chat, line);
    this.fetchImages(cx);
    this.chat.busy = false;
    this.toEnd();
    cx.notify();
  }

  // The live terminal of this chat's session, if one runs.
  sessionTerminal() {
    return terminals().find((t) => t.labels?.[SESSION_LABEL] === this.key && t.state === "live") ?? null;
  }

  // Finds the session or starts it, then reads it until it ends.
  async attach(cx) {
    const space = spaces().find((s) => s.id === this.spaceId);
    if (!space || !this.tab) { this.problem = "This chat belongs to no space."; cx.notify(); return; }
    this.on = space.machine ?? null;
    const live = this.sessionTerminal();
    if (live) {
      this.terminal = live.address;
      this.dir = live.labels[DIR_LABEL];
    } else {
      const relay = await readTextFile(`${appHome()}/mods/agent-chat/relay.sh`);
      if (relay == null) { this.problem = "relay.sh is missing from the agent-chat mod."; cx.notify(); return; }
      this.dir = sessionDir(this.key);
      const folder = props()?.folder ?? space.folder;
      const r = await hc(runArgs({ machine: this.on, folder, space: space.id, tab: this.tab, key: this.key, dir: this.dir, relay }));
      let address = null;
      try { address = JSON.parse(r.stdout).address; } catch { /* reported below */ }
      if (r.code !== 0 || !address) { this.problem = `The session did not start: ${r.stderr.trim() || r.stdout.trim()}`; cx.notify(); return; }
      this.terminal = qualify(address, this.on);
      // The view is the session's interface; its terminal shows only the relay's line.
      run("terminal.park", { terminal: this.terminal });
    }
    cx.notify();
    await this.read(cx);
  }

  async read(cx) {
    while (!this.chat.ended) {
      let r;
      try {
        r = await exec("sh", ["-c", READ, "agent-chat", this.dir, String(this.offset)], { on: this.on, timeout: 30000 });
      } catch (e) {
        this.problem = `The session could not be read: ${e?.message ?? e}`;
        cx.notify();
        await exec("sleep", ["3"]);
        continue;
      }
      if (this.problem) { this.problem = null; cx.notify(); }
      const { lines, bytes } = takeLines(r.stdout);
      this.offset += bytes;
      let changed = false, turnEnded = false;
      const context = this.chat.context;
      for (const line of lines) {
        changed = applyLine(this.chat, line) || changed;
        turnEnded ||= line.startsWith('{"type":"result"');
      }
      // After each turn the view asks for the context breakdown; the answer arrives in a later read.
      if (turnEnded && !this.chat.ended) this.write(contextRequest(contextRequestId()));
      if (this.chat.context !== context && this.terminal) setShared(`agent-chat.context.${this.terminal}`, this.chat.context);
      // The terminal is gone without the relay's last line (killed): the session ended too.
      if (this.sessionTerminal()) this.seen = true;
      else if (!lines.length && this.seen) {
        applyLine(this.chat, '{"type":"agent_chat_exit"}');
        changed = true;
      }
      if (changed) { this.fetchImages(cx); if (this.follow) this.toEnd(); cx.notify(); }
    }
  }

  // Copies the images the rows name into the cache, each path once: a copy per path, or why not.
  fetchImages(cx) {
    for (const row of this.chat.rows) {
      for (const path of imagePaths(row)) {
        if (this.images.has(path)) continue;
        this.images.set(path, { loading: true });
        cx.spawn(async (cx) => {
          try {
            this.images.set(path, { src: await cachedImage(this.on, path) });
          } catch (e) {
            this.images.set(path, { error: String(e?.message ?? e) });
          }
          cx.notify();
        });
      }
    }
  }

  // A row's images under its content, each in a box of IMAGE_H the image fits in.
  withImages(row, el, t) {
    const paths = imagePaths(row);
    if (!paths.length) return el;
    const box = (path) => {
      const got = this.images.get(path);
      const frame = div().w_full().h(IMAGE_H).mt(IMAGE_GAP).flex().items_center().justify_center().rounded(10).bg(t.chrome).overflow_hidden();
      if (got?.src) return frame.child(image(got.src).size_full());
      return frame.px(12).text_size(12).text_color(t.muted).child(got?.error ?? `Loading ${path}…`);
    };
    return v_flex().w_full().child(el).children(paths.map(box));
  }

  // Writes one stream-json line to the session's stdin; writes go out one at a time, in order.
  write(line) {
    const go = () => exec("sh", ["-c", WRITE, "agent-chat", this.dir, line], { on: this.on, timeout: 15000 })
      .then((r) => r.code === 0, () => false);
    const done = this.writes.then(go);
    this.writes = done;
    return done;
  }

  async send(text, cx) {
    if (!this.dir || this.chat.ended) return false;
    markSent(this.chat, text);
    this.follow = true;
    this.toEnd();
    cx.notify();
    const ok = await this.write(userMessage(text));
    if (!ok) { unmarkSent(this.chat, text); cx.notify(); }
    return ok;
  }

  // Answers a permission prompt; the prompt opens again when the answer does not reach the session.
  async answer(row, behavior, cx) {
    if (!answerPrompt(this.chat, row.id, behavior)) return;
    cx.notify();
    if (await this.write(promptAnswer(row.id, behavior, row.input))) return;
    row.answered = false;
    delete row.answer;
    row.rev++;
    this.problem = "The answer did not reach the session.";
    cx.notify();
  }

  // The oldest open permission prompt, as a card above the box with buttons to allow or deny.
  promptCard(t) {
    const open = openPrompts(this.chat);
    const row = open[0];
    if (!row) return null;
    const button = (id, label, bg, fg, behavior) => div().id(id).h(28).px(14).flex_none().flex().items_center().justify_center()
      .rounded(14).text_size(13).bg(bg).text_color(fg).cursor_pointer()
      .on_click((_e, cx) => cx.spawn((cx) => this.answer(row, behavior, cx)))
      .child(label);
    return v_flex().id("prompt").w_full().px(16).pt(8).items_center()
      .child(v_flex().w_full().max_w(800).gap(8).px(14).py(10).rounded(14).bg(t.surface).border(1).border_color(t.blocked)
        .child(h_flex().gap(6).items_center().text_size(13).min_w(0)
          .child(div().flex_none().font_semibold().child(`Allow ${row.tool}?`))
          .child(div().min_w(0).truncate().text_color(t.muted).child(toolSummary(row, this.chat.cwd) || row.description)))
        .child(h_flex().gap(8).items_center()
          .child(button("allow", "Allow", t.accent, t.accent_foreground, "allow"))
          .child(button("deny", "Deny", t.chrome, t.foreground, "deny"))
          .when(open.length > 1, (el) => el.child(div().text_size(12).text_color(t.muted).child(`${open.length - 1} more waiting`)))));
  }

  // The rows the list shows.
  items() {
    const rows = this.chat.rows;
    const last = rows.at(-1);
    return this.chat.busy && !(last?.k === "assistant" && last.streaming) ? [...rows, WORKING] : rows;
  }

  toEnd() {
    this.scroll.scroll_to_bottom();
  }

  colWidth() { return columnWidth(this.width / appZoom()); }

  height(row) {
    if (row === WORKING) return STATUS_H;
    const w = this.colWidth(), open = this.open.has(row.id), zoom = appZoom();
    const c = this.heights.get(row);
    if (c && c.w === w && c.open === open && c.zoom === zoom && c.rev === row.rev) return c.h;
    const h = rowHeight(row, w, open, zoom);
    this.heights.set(row, { w, open, zoom, rev: row.rev, h });
    return h;
  }

  // A row's content. No handlers: virtual list rows cannot have any (on_item_click on the list).
  body(row, t) {
    const w = this.colWidth();
    switch (row.k) {
      case "user":
        return h_flex().w_full().justify_end().py(ROW_PAD_Y)
          .child(v_flex().max_w(bubbleWidth(w)).px(BUBBLE_PAD_X).py(BUBBLE_PAD_Y).rounded(16)
            .bg(t.surface).border(1).border_color(t.border).text_color(t.foreground)
            .when(Boolean(row.pending), (el) => el.opacity(0.6))
            .child(markdownView(row.id, row.text, t, bubbleTextWidth(w))));
      case "assistant":
        return div().w_full().py(ROW_PAD_Y).text_color(t.foreground).child(markdownView(row.id, row.text, t, w));
      case "tool": return this.tool(row, t, w);
      case "perm":
        return h_flex().w_full().h(CARD_ROW_H).items_center()
          .child(div().px(12).py(6).rounded(10).border(1).border_color(row.answered ? t.border : t.blocked)
            .text_size(12.5).text_color(row.answered ? t.muted : t.foreground).truncate()
            .child(row.answer ? `${row.answer === "allow" ? "Allowed" : "Denied"} · ${row.tool}`
              : row.answered ? `Permission answered · ${row.tool}` : `Waiting for permission · ${row.tool} ${toolSummary(row, this.chat.cwd)}`));
      case "working":
        return h_flex().w_full().h(STATUS_H).gap(8).items_center().text_size(12.5).text_color(t.muted)
          .child(div().text_color(t.working).frames(SPINNER, 90)).child("Working");
      default:
        return h_flex().w_full().h(STATUS_H).items_center().justify_center().text_size(12).text_color(t.muted).child(row.text || "");
    }
  }

  // A tool call: a chip with the tool's name and what it works on; open, its input and result under it.
  tool(row, t, w) {
    const open = this.open.has(row.id);
    const state = row.error ? div().flex_none().text_color(t.blocked).child("failed")
      : row.done ? div().flex_none().text_color(t.done).child("✓")
        : div().flex_none().text_color(t.working).frames(SPINNER, 90);
    const chip = h_flex().h(CHIP_H).max_w(w).px(10).gap(6).items_center().rounded(14).bg(t.chrome).border(1).border_color(t.border)
      .text_size(12.5)
      .child(div().flex_none().font_semibold().text_color(t.foreground).child(row.name ?? "tool"))
      .child(div().min_w(0).truncate().text_color(t.muted).child(toolSummary(row, this.chat.cwd)))
      .child(state)
      .child(div().flex_none().text_color(t.muted).child(open ? "▴" : "▾"));
    const box = v_flex().w_full().py(CHIP_PAD_Y).gap(CHIP_GAP).child(h_flex().child(chip));
    if (!open) return box;
    return box.child(div().pl(OPEN_INDENT).text_color(t.foreground).child(markdownView(row.id, toolDetail(row), t, w - OPEN_INDENT)));
  }

  click(key, cx) {
    const row = this.chat.byId.get(key);
    if (row?.k !== "tool") return;
    if (this.open.has(key)) this.open.delete(key); else this.open.add(key);
    cx.notify();
  }

  list(t) {
    const items = this.items(), n = items.length;
    const sizes = items.map((r) => this.height(r));
    const pad = Math.max(GUTTER, Math.floor((this.width / appZoom() - this.colWidth()) / 2));
    return v_flex().relative().flex_1().min_h(0)
      .on_scroll_wheel((e, cx) => { if (this.follow && e?.delta?.y > 0) { this.follow = false; cx.notify(); } })
      .child(v_virtual_list("chat", n, sizes, (i) => items[i].id, (range) => {
        if (range.end >= n) this.follow = true;
        const out = [];
        for (let i = range.start; i < range.end; i++) {
          out.push(div().h(sizes[i]).w_full().pl(pad).pr(pad).overflow_hidden().child(this.withImages(items[i], this.body(items[i], t), t)));
        }
        return out;
      }).track_scroll(this.scroll).on_item_click((key, cx) => this.click(key, cx)))
      .child(Scrollbar.vertical("chat").absolute().inset_0());
  }

  center(t, text) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().px(24).text_size(13).text_color(t.muted).child(text);
  }

  render() {
    const t = theme();
    const fixture = Boolean(props()?.fixture);
    const main = this.chat.rows.length ? this.list(t)
      : this.center(t, this.problem ?? (fixture || this.dir ? "No messages yet." : checking() ? "" : "Starting the session…"));
    return v_flex().id("root").size_full().min_w(0).bg(t.background).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) >= 1) { this.width = size.width; cx.notify(); } })
      .child(main)
      .when(Boolean(this.problem) && this.chat.rows.length > 0, (el) => el.child(
        div().w_full().px(16).text_size(12).text_color(t.blocked).child(this.problem)))
      .when(!fixture && openPrompts(this.chat).length > 0, (el) => el.child(this.promptCard(t)))
      .child(this.composer.render(t, { disabled: fixture || !this.dir || this.chat.ended }));
  }
}
