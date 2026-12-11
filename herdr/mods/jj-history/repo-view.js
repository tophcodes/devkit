// The repository that the right panel's repository panels (Files, Version control, Changes)
// show for a session. wb-side publishes the repositories each session works in as the shared
// state `wb-side.sessionProjects`: `{ <space id>: [entry] }`, an entry being
// `{ project, machine, folder, root, label }`. `project` is the registered project's id (null for
// a repository no project names), `folder` the checkout the session works in (a jj workspace's
// own folder), `root` the main repository and `label` the folder with the home as `~`. The repo
// picker keeps a pick per space in the shared state `wb.repoView`, `{ <space id>: <entry key> }`.
// A space without a valid pick shows the repository the focused terminal works in, else its
// first. wb-side, change-issue, cockpit-files and jj-history hold identical copies of this file
// (copies.test.mjs). Nothing here touches herdr, so it runs under `node` (repo-view.test.mjs).

export const SESSION_REPOS = "wb-side.sessionProjects";
export const REPO_VIEW = "wb.repoView";

/** An entry's key in `wb.repoView`: its project, else its folder. */
export const entryKey = (e) => (e.project ? `project:${e.project}` : `folder:${e.folder}`);

/** Whether `path` is `folder` or lies below it. */
export function within(path, folder) {
  if (!path || !folder) return false;
  const f = folder.endsWith("/") ? folder.slice(0, -1) : folder;
  return path === f || path.startsWith(`${f}/`);
}

/** The entries published for a space, those with a folder only; [] without any. */
export function sessionRepos(published, spaceId) {
  const list = published && typeof published === "object" ? published[spaceId] : null;
  return Array.isArray(list) ? list.filter((e) => e && typeof e.folder === "string" && e.folder) : [];
}

/** The folder the focused terminal works in: its `herdr.folder` label, else its pane's live
 *  folder, else the focus's own folder. Null without a focus. `focused`, `terminals` and `panes`
 *  are herdr's values. */
export function focusFolder(focused, terminals, panes) {
  if (!focused) return null;
  const label = focused.terminal ? terminals.find((t) => t.address === focused.terminal)?.labels?.["herdr.folder"] : null;
  if (label) return label;
  const pane = focused.pane ? panes.find((p) => p.pane === focused.pane) : null;
  return pane?.cwd || focused.cwd || null;
}

/** The entry the repository panels show: the picked one (`pick`, an entry key), else the one
 *  `folder` lies in (in its checkout or its main repository), else the first. Null for none. */
export function shownRepo(entries, pick, folder) {
  if (!entries.length) return null;
  return entries.find((e) => entryKey(e) === pick)
    ?? entries.find((e) => within(folder, e.folder))
    ?? entries.find((e) => within(folder, e.root))
    ?? entries[0];
}

/** The shown space's entry from herdr's values: `space` the active space, `published` and `picks`
 *  the shared states above. Null without a space or before wb-side published its entries. */
export function shownRepoOf({ space, published, picks, focused, terminals, panes }) {
  if (!space) return null;
  const pick = picks && typeof picks === "object" ? picks[space.id] : null;
  return shownRepo(sessionRepos(published, space.id), pick, focusFolder(focused, terminals, panes));
}
