// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Stefano Ginella
// Modified copy of herdr-powertools' git-panel `lanes.js`
// (https://github.com/stefanoginella/herdr-powertools): it lays out jj graph rows and
// draws no line to a parent outside the rows.
//
// Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
// except in compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to
// in writing, software distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License
// for the specific language governing permissions and limitations under the License.

// Where each commit of a history is drawn, and the lines between them.
//
// Nothing here touches the app, so it runs under `node`: test a change to it there.
//
// The commits come newest first, every commit before its parents (`jj log` order).
// `lanes` is the columns as they stand under the row being placed: each holds the commit it
// is waiting for, or nothing. A column that ends is left empty, never taken out, so the ones
// right of it never move and a line that passes a row is always straight. The leftmost empty
// column is used again, which keeps the graph narrow.
//
// A parent that is not among the commits gets no line: a revset shows a range of the
// history, and a line to a commit outside it would run to the bottom and end nowhere.
// Known limitation: jj's elided edges (an ancestor in the range reached through commits
// outside it) are not drawn either; drawing them needs the ancestry within the range.
//
// The layout is the one described by pvigier ("Commit graph drawing algorithms") and DoltHub
// ("Drawing a commit graph"). Giving each row its own few lines, to be painted over that row
// alone, is how the Herdr mod rabeeh-ta/herdr-git-graph draws its graph.

// A row's lines are [fromLane, fromY, toLane, toY, color], with Y one of these.
export const TOP = 0, MID = 1, BOTTOM = 2;

// commits: [{ commit, parents: [commit id] }], the rows of vcs.graph. Returns { rows, width }:
// one row for each commit, { lane, color, lines }, and the number of columns the widest row
// needs.
export function layout(commits) {
  const shown = new Set(commits.map((c) => c.commit));
  const lanes = [];
  let colors = 0, width = 0;
  const free = () => {
    const at = lanes.indexOf(null);
    if (at >= 0) return at;
    lanes.push(null);
    return lanes.length - 1;
  };
  const waiting = (id) => lanes.findIndex((l) => l && l.id === id);
  const rows = commits.map((commit) => {
    const lines = [];
    let lane = waiting(commit.commit), color;
    if (lane < 0) {
      // Nothing above leads here: the head of a line of work.
      lane = free();
      color = colors++;
    } else color = lanes[lane].color;
    for (let i = 0; i < lanes.length; i++) {
      const l = lanes[i];
      if (!l) continue;
      if (l.id === commit.commit) {
        // A line from above that ends here.
        lines.push([i, TOP, lane, MID, l.color]);
        lanes[i] = null;
      } else lines.push([i, TOP, i, BOTTOM, l.color]);
    }
    lanes[lane] = null;
    commit.parents.filter((p) => shown.has(p)).forEach((parent, n) => {
      let to = waiting(parent);
      if (n === 0) {
        // The first parent goes on in this column, in this color, unless a column left of
        // this one is already waiting for it: then this line joins that one. A column
        // right of this one that waits for it too joins here, at the parent.
        if (to < 0 || to > lane) { to = lane; lanes[lane] = { id: parent, color }; }
        lines.push([lane, MID, to, BOTTOM, color]);
        return;
      }
      // Another parent (a merge) takes a column, and a color, of its own.
      if (to < 0) { to = free(); lanes[to] = { id: parent, color: colors++ }; }
      lines.push([lane, MID, to, BOTTOM, lanes[to].color]);
    });
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
    for (const l of lines) width = Math.max(width, l[0] + 1, l[2] + 1);
    width = Math.max(width, lane + 1);
    return { lane, color, lines };
  });
  return { rows, width };
}
