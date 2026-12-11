// What the history rows show, and the props a click hands the diff popup. Nothing here
// touches the app, so it runs under `node`: test a change to it there.

import { TOP, MID, BOTTOM } from "./lanes.js";

// The colours lanes cycle through, as theme names.
export const LANE_COLORS = ["ansi4", "ansi2", "ansi5", "ansi3", "ansi6", "ansi1"];
export const laneColor = (n) => LANE_COLORS[n % LANE_COLORS.length];

/** A graph row (vcs.graph) as the panel shows it: the change id split at its shortest
 *  unique prefix, the description or a placeholder, and one tag per bookmark and per
 *  workspace whose working copy the commit is (`<name>@`). */
export function commitRow(row) {
  const prefix = row.change.startsWith(row.changePrefix) ? row.changePrefix : "";
  return {
    key: row.commit,
    prefix,
    rest: row.change.slice(prefix.length),
    desc: row.desc || null,
    tags: [
      ...row.workingCopies.map((name) => ({ text: `${name}@`, kind: "workspace" })),
      ...row.bookmarks.map((name) => ({ text: name, kind: name.includes("@") ? "remote" : "bookmark" })),
    ],
    current: row.current,
    time: row.time,
  };
}

/** The props for diff-view that show one commit's changes against its first parent. The
 *  root commit has no parent and opens nothing (null). */
export function diffProps(row, repo) {
  const from = row.parents[0];
  if (!from) return null;
  const title = `${row.change} ${row.desc || "(no description)"}`;
  return { on: repo.on, root: repo.root, from, to: row.commit, path: null, title };
}

/** The lines of a lanes.js row as [x1, y1, x2, y2, colorIndex] in px, for a row `height`
 *  high with lanes `width` apart; each lane's centre is half a lane in. */
export function segments(lines, width, height) {
  const x = (lane) => lane * width + width / 2;
  const y = (at) => (at === TOP ? 0 : at === MID ? height / 2 : at === BOTTOM ? height : 0);
  return lines.map(([fromLane, fromY, toLane, toY, color]) => [x(fromLane), y(fromY), x(toLane), y(toY), color]);
}

/** The folder of a jj repository's store, given a workspace root and the text of its
 *  `.jj/repo` file. A secondary workspace's file holds the store's path, relative to the
 *  `.jj` folder or absolute; the default workspace has a folder there and passes null. */
export function storeDir(root, repoFile) {
  const base = `${root}/.jj`;
  if (repoFile === null) return `${base}/repo`;
  const target = repoFile.trim();
  const parts = (target.startsWith("/") ? target : `${base}/${target}`).split("/");
  const out = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return `/${out.join("/")}`;
}

// Whether a block showing mod `name` is on the shown path of the live layout tree: no
// hidden node on the way, and each stack's active child (its first without one).
// SPDX-License-Identifier: MIT
// Adapted from `onPath` in flockbook's herdr-app mod `state.js`
// (https://github.com/minchenlee/flockbook), Copyright (c) 2026 Minchen Lee; the licence
// text is in herdr/LICENSES/MIT.txt.
export const holds = (node, name) => Boolean(node && typeof node === "object"
  && (node.content?.mod === name || (Array.isArray(node.children) && node.children.some((c) => holds(c, name)))));
export function onScreen(node, name) {
  if (!node || typeof node !== "object" || node.hidden) return false;
  if (node.content?.mod === name) return true;
  const kids = Array.isArray(node.children) ? node.children : [];
  if (node.type === "stack") return onScreen(kids.find((c) => c?.id === node.active) ?? (node.active ? null : kids[0]), name);
  return kids.some((c) => onScreen(c, name));
}
