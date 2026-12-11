// The right-click menu of a tree row and the GitHub page of a file, as plain data. Nothing here
// touches the app, so it runs under `node` (menu.test.mjs). main.js runs the entries.

/** A path as a jj fileset that names exactly that file, relative to the root. */
export const filesetOf = (path) => `root-file:"${path.replace(/[\\"]/g, "\\$&")}"`;

// Prints the newest commit of the checkout that is on `origin` as `<commit>\t<bookmarks>`, the
// remote bookmarks there separated by spaces, then a line `present` when that commit holds the
// file. Prints nothing when no commit of the checkout is on the remote.
// jj: the newest commit in `::@ & ::remote_bookmarks(remote=exact:"origin")`, the commit the
// session's pushed bookmark points to, else where @ left the trunk. git: the fork point of HEAD
// and its upstream, else of HEAD and origin/HEAD.
//   $1: the repository root, $2: the path relative to it, $3: the same path as a jj fileset.
export const REF_SCRIPT = `root=$1 path=$2 fileset=$3
if [ -d "$root/.jj" ] && command -v jj >/dev/null 2>&1; then
  j() { jj -R "$root" --ignore-working-copy --color=never "$@"; }
  line=$(j log --no-graph -r 'latest(heads(::@ & ::remote_bookmarks(remote=exact:"origin")))' \\
    -T 'commit_id ++ "\\t" ++ remote_bookmarks.filter(|b| b.remote() == "origin").map(|b| b.name()).join(" ") ++ "\\n"') || exit
  [ -n "$line" ] || exit 0
  printf '%s\\n' "$line"
  [ -n "$(j file list -r "\${line%%\t*}" "$fileset" 2>/dev/null)" ] && echo present
  exit 0
fi
cd "$root" || exit 1
id=$(git merge-base HEAD '@{upstream}' 2>/dev/null || git merge-base HEAD origin/HEAD 2>/dev/null) || exit 0
printf '%s\\t%s\\n' "$id" "$(git for-each-ref --points-at "$id" --format='%(refname:lstrip=3)' refs/remotes/origin | grep -vx HEAD | tr '\\n' ' ')"
git cat-file -e "$id:$path" 2>/dev/null && echo present
exit 0`;

/** REF_SCRIPT's arguments after `-c`, for a path relative to the root. */
export const refArgs = (root, path) => ["-c", REF_SCRIPT, "github-ref", root, path, filesetOf(path)];

/** REF_SCRIPT's output as `{ commit, bookmarks, present }`, null when it printed no commit. */
export function parseRef(stdout) {
  const [first = "", ...rest] = String(stdout ?? "").split("\n");
  const [commit, names = ""] = first.split("\t");
  if (!/^[0-9a-f]{7,}$/.test(commit ?? "")) return null;
  return { commit, bookmarks: names.split(" ").filter(Boolean), present: rest.includes("present") };
}

/** The ref a GitHub link names: the remote bookmark at the commit, else the commit itself. */
export const refName = (ref) => ref.bookmarks[0] ?? ref.commit;

/** A file's page on GitHub: `github` the repository's page, `ref` a bookmark or commit. */
export function blobUrl(github, ref, path) {
  const enc = (s) => s.split("/").map(encodeURIComponent).join("/");
  return `${github}/blob/${enc(ref)}/${enc(path)}`;
}

/** What Show on GitHub does: `{ url }`, or `{ reason }` while it is greyed out. `github` is the
 *  repository's GitHub page (null: none), `ref` parseRef's result; undefined while unknown. */
export function githubTarget(github, ref, path) {
  if (github === undefined || ref === undefined) return { reason: "Looking up the remote…" };
  if (!github) return { reason: "The repository has no GitHub remote" };
  if (!ref) return { reason: "No commit of this checkout is on the remote yet" };
  if (!ref.present) return { reason: "Not on the remote yet: no pushed commit holds this file" };
  return { url: blobUrl(github, refName(ref), path) };
}

/** The menu of a row: entries `{ id, label, disabled?, tooltip? }` and `{ separator: true }`.
 *  `dir`: a folder; `kind`: the row's change since the session's base ("A", "M", "D", "R") or
 *  null; `machine`: the repository's machine, null for this one; `github`: githubTarget's result. */
export function menuItems({ dir, kind, machine, github }) {
  const show = machine ? { id: "show", label: "Show in folder", disabled: true, tooltip: `On ${machine}` }
    : { id: "show", label: "Show in folder" };
  const copy = { id: "copy-path", label: "Copy path" };
  if (dir) return [show, copy];
  const gone = kind === "D" ? { disabled: true, tooltip: "Deleted since the session's base" } : {};
  const unchanged = kind ? {} : { disabled: true, tooltip: "Unchanged since the session's base" };
  return [
    { id: "open-helix", label: "Open in helix", ...gone },
    { id: "open-helix-pane", label: "Open in helix pane", ...gone },
    { id: "open-default", label: "Open in default app", ...gone },
    { separator: true },
    { id: "diff", label: "View diff", ...unchanged },
    { id: "diff-helix", label: "View diff in helix", ...unchanged },
    { separator: true },
    kind === "D" ? { ...show, ...gone } : show,
    copy,
    github?.url ? { id: "github", label: "Show on GitHub" }
      : { id: "github", label: "Show on GitHub", disabled: true, tooltip: github?.reason ?? "Looking up the remote…" },
  ];
}

/** The popup's height for a menu: rows of 30 px and separators of 9 px, each with a 2 px gap,
 *  and 12 px of padding. */
export const menuHeight = (items) => 12 + items.reduce((h, it) => h + (it.separator ? 11 : 32), 0);
