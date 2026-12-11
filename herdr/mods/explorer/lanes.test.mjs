import test from "node:test";
import assert from "node:assert/strict";
import { layout, TOP, MID, BOTTOM } from "./lanes.js";

const c = (commit, ...parents) => ({ commit, parents });

test("a straight line of commits stays in one lane", () => {
  const { rows, width } = layout([c("c", "b"), c("b", "a"), c("a")]);
  assert.equal(width, 1);
  assert.deepEqual(rows.map((r) => r.lane), [0, 0, 0]);
  assert.deepEqual(rows[0].lines, [[0, MID, 0, BOTTOM, 0]]);
  assert.deepEqual(rows[1].lines, [[0, TOP, 0, MID, 0], [0, MID, 0, BOTTOM, 0]]);
  assert.deepEqual(rows[2].lines, [[0, TOP, 0, MID, 0]]);
});

test("two heads on one fork point take two lanes that join at it", () => {
  // Two workspaces' working copies, both on main.
  const { rows, width } = layout([c("ws2", "main"), c("wc", "one"), c("one", "main"), c("main")]);
  assert.equal(width, 2);
  assert.deepEqual(rows.map((r) => r.lane), [0, 1, 1, 0]);
  assert.notEqual(rows[0].color, rows[1].color);
  // The lane of ws2 passes the rows of the other head straight.
  assert.deepEqual(rows[1].lines[0], [0, TOP, 0, BOTTOM, rows[0].color]);
  // Under one, whose parent the first lane already waits for, the second lane bends into it.
  assert.deepEqual(rows[2].lines, [[0, TOP, 0, BOTTOM, rows[0].color], [1, TOP, 1, MID, rows[1].color], [1, MID, 0, BOTTOM, rows[1].color]]);
  assert.deepEqual(rows[3].lines, [[0, TOP, 0, MID, rows[0].color]]);
});

test("a merge gives its second parent a lane and a color of its own", () => {
  const { rows, width } = layout([c("m", "a", "b"), c("b", "base"), c("a", "base"), c("base")]);
  assert.equal(width, 2);
  assert.deepEqual(rows[0].lines, [[0, MID, 0, BOTTOM, 0], [0, MID, 1, BOTTOM, 1]]);
  assert.equal(rows[1].lane, 1);
  assert.equal(rows[1].color, 1);
  assert.equal(rows[2].lane, 0);
  assert.equal(rows[3].lane, 0);
});

test("an ended lane stays empty until a new head reuses it", () => {
  // x's lane ends at base; y, a later head, takes the leftmost free lane again.
  const { rows } = layout([c("w", "base"), c("x", "base"), c("base", "root"), c("y", "root"), c("root")]);
  assert.deepEqual(rows.map((r) => r.lane), [0, 1, 0, 1, 0]);
});

test("a parent outside the rows gets no line", () => {
  // The fork point's parent and a merge parent lie outside the revset.
  const { rows, width } = layout([c("top", "fork", "elsewhere"), c("fork", "older")]);
  assert.equal(width, 1);
  assert.deepEqual(rows[0].lines, [[0, MID, 0, BOTTOM, 0]]);
  assert.deepEqual(rows[1].lines, [[0, TOP, 0, MID, 0]]);
});

test("no commits lay out to nothing", () => {
  assert.deepEqual(layout([]), { rows: [], width: 0 });
});
