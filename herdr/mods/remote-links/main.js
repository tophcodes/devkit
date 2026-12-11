// The dialog link.js opens for an image or a Markdown file. Props: `title` (where the file lies)
// and either `image: { src, size }` or `markdown`, the parts from markdown.js's splitImages with
// each image as `{ alt, src, size }` or `{ alt, missing }`. `src` is relative to the herdr-app
// home; `size` is the image's pixel size or null. Esc or a click beside it closes the dialog.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { closeOverlay, props, theme } from "herdr";

// The height an image of unknown size gets; image() fits it inside.
const UNKNOWN_HEIGHT = 240;

export default class FileViewer extends View {
  init() {
    this.size = { width: 0, height: 0 };
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const body = p.image ? this.image(p.image, t) : this.markdown(p.markdown ?? [], t);
    return v_flex()
      .id("root")
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      })
      .child(
        h_flex()
          .flex_none()
          .h(36)
          .px(12)
          .gap(8)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .bg(t.chrome)
          .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.muted).child(p.title ?? ""))
          .child(
            div()
              .id("close")
              .flex_none()
              .px(6)
              .rounded(4)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click(() => closeOverlay(p.overlay))
              .child("✕"),
          ),
      )
      .child(body);
  }

  // The image scaled down to fit the dialog, never up.
  image({ src, size }, t) {
    const room = { w: Math.max(this.size.width - 32, 1), h: Math.max(this.size.height - 36 - 32, 1) };
    const scale = size ? Math.min(1, room.w / size.w, room.h / size.h) : 1;
    const box = size ? div().w(size.w * scale).h(size.h * scale) : div().size_full();
    return div()
      .flex_1()
      .min_h(0)
      .p(16)
      .flex()
      .items_center()
      .justify_center()
      .bg(t.canvas)
      .child(box.child(image(src).size_full()));
  }

  markdown(parts, t) {
    const width = Math.max(this.size.width - 48, 1);
    return v_flex()
      .id("markdown")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(24)
      .py(16)
      .gap(12)
      .children(
        parts.map((part, i) => {
          if (part.text !== undefined) return TextView.markdown(`md-${i}`, part.text).selectable(true);
          if (part.missing) {
            return div().text_size(13).text_color(t.muted).child(`Image ${part.alt ? `"${part.alt}" ` : ""}not shown: ${part.missing}`);
          }
          const w = part.size ? Math.min(part.size.w, width) : width;
          const h = part.size ? (w * part.size.h) / part.size.w : UNKNOWN_HEIGHT;
          return div().flex_none().w(w).h(h).child(image(part.src).size_full());
        }),
      );
  }
}
