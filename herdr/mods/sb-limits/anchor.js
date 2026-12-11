// Where a bottom-bar popup opens: above the bar, on its chip's edge. No herdr imports, so it runs
// under `node` (sb-limits/anchor.test.mjs). sb-limits, sb-context, sb-machines and sb-session each
// hold this file; keep the copies identical.
//
// Units: an element's bounds and an overlay's `at` are window pixels; an overlay's width and
// height and the layout's sizes are mod pixels, which the app multiplies by the zoom.

// The bar's row height in the layout and the chip's height in segment.js.
const BAR_H = 36;
const CHIP_H = 22;
// Room between the popup's bottom edge and the bar's top, in mod pixels.
const GAP = 4;

/**
 * The overlay `at` (the popup's top left) for a popup of `width` × `height` opened from a chip
 * whose window bounds are `chip`: its bottom edge GAP above the bar's top and its right edge on
 * the chip's right edge, or its left edge on the chip's left edge with `start`. Clamped to the
 * window's left and top edges. Null without bounds, so the popup opens at the pointer.
 */
export function popupAt(chip, width, height, zoom = 1, start = false) {
  if (!chip) return null;
  const barTop = chip.y - ((BAR_H - CHIP_H) / 2) * zoom;
  const x = start ? chip.x : chip.x + chip.width - width * zoom;
  const y = barTop - (height + GAP) * zoom;
  return { x: Math.max(0, x), y: Math.max(0, y) };
}
