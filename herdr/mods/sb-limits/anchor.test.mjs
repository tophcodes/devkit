import test from "node:test";
import assert from "node:assert/strict";
import { popupAt } from "./anchor.js";

// A chip 22 px high, centred in the 36 px bar: its top is 7 px below the bar's top.
const chip = (x, y, width, zoom = 1) => ({ x, y, width: width * zoom, height: 22 * zoom });

test("popupAt puts the popup's bottom 4 px above the bar and its right edge on the chip's", () => {
  // Bar top at 1000; popup 340×150.
  assert.deepEqual(popupAt(chip(1500, 1007, 200), 340, 150), { x: 1700 - 340, y: 1000 - 4 - 150 });
});

test("popupAt aligns the left edges with start", () => {
  assert.deepEqual(popupAt(chip(280, 1007, 300), 440, 200, 1, true), { x: 280, y: 1000 - 4 - 200 });
});

test("popupAt scales the popup's size, the gap and the bar by zoom; bounds stay as given", () => {
  // At zoom 1.4 the chip's top is 7 × 1.4 = 9.8 px below the bar's top.
  const at = popupAt(chip(1500, 1009.8, 200, 1.4), 340, 150, 1.4);
  assert.equal(at.x, 1500 + 280 - 340 * 1.4);
  assert.ok(Math.abs(at.y - (1000 - (150 + 4) * 1.4)) < 1e-9);
});

test("popupAt keeps the popup inside the window's left and top edges", () => {
  assert.deepEqual(popupAt(chip(10, 100, 50), 340, 400), { x: 0, y: 0 });
});

test("popupAt gives null without bounds, so the popup opens at the pointer", () => {
  assert.equal(popupAt(undefined, 340, 150), null);
});
