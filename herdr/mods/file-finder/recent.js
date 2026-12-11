// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the go-to-file mod of herdr-powertools.
//
// The files opened through the finder, by repository. Nothing here touches the app, so it runs
// under `node` (recent.test.mjs); main.js keeps the map in the shared state `RECENT`.

// The shared state key: { "<machine>\n<root>": [path under the root, newest first] }.
export const RECENT = "file-finder.recent";
// How many files a repository keeps, and how many repositories are kept.
const PER = 12, PROJECTS = 40;

// A repository's key: its machine (empty for this one) and its root.
export const key = (root, on) => `${on ?? ""}\n${root}`;

// The files opened lately in the repository `project`, newest first.
export function recent(all, project) {
  const kept = all && typeof all === "object" ? all[project] : null;
  return Array.isArray(kept) ? kept.filter((p) => typeof p === "string") : [];
}

// The map after `path` was opened in `project`: the path is the newest of its repository, and
// its repository the newest of all. The oldest repository past `PROJECTS` drops out.
export function remember(all, project, path) {
  const kept = all && typeof all === "object" && !Array.isArray(all) ? { ...all } : {};
  const mine = [path, ...recent(all, project).filter((p) => p !== path)].slice(0, PER);
  delete kept[project];
  const names = Object.keys(kept);
  for (const old of names.slice(0, Math.max(0, names.length - PROJECTS + 1))) delete kept[old];
  return { ...kept, [project]: mine };
}

// What an empty query shows: the files opened lately, then the listed paths in their order, at
// most `most`. A recent file the listing lacks was removed, and is left out; a listing that was
// `cut` may lack a file that exists, so then every recent file stays.
export function first(paths, lately, cut, most) {
  const listed = cut ? null : new Set(paths);
  const head = lately.filter((p) => !listed || listed.has(p)).slice(0, most), seen = new Set(head);
  for (let i = 0; i < paths.length && head.length < most; i++) if (!seen.has(paths[i])) head.push(paths[i]);
  return head;
}
