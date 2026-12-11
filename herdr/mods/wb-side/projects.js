// Sessions and projects, without the app: which folders a session works in, which registered
// projects those folders belong to, how far its OpenSpec change is, and a project's GitHub page.
// Nothing here touches herdr, so it runs under `node` (projects.test.mjs).
//
// A session is a space. A project is `{ id, name, machine, folder, color, icon }`: a repository
// on a machine (null: this computer), its folder as the person typed it ("" or "~": home).

/** The machine of a terminal address ("fram/t13" -> "fram"), null for this computer. */
export function machineOf(address) {
  const parts = String(address ?? "").split("/");
  return parts.length === 2 && parts[0] ? parts[0] : null;
}

/** A space's id as its machine's labels write it: without the `<machine>/` prefix. */
export function localId(space) {
  const m = space.machine ?? null;
  return m && space.id.startsWith(`${m}/`) ? space.id.slice(m.length + 1) : space.id;
}

/** The terminals of a space: on its machine, labelled with its id. `terminals` is herdr's
 *  `terminals()`. */
export function spaceTerminals(space, terminals) {
  const machine = space.machine ?? null, id = localId(space);
  return terminals.filter((t) => machineOf(t.address) === machine && t.labels?.["herdr.space"] === id);
}

/** The folders a session works in, each once: the space's folder ("" is home), then each of
 *  its terminals' `herdr.folder` and the ":"-separated `herdr.folders` labels. */
export function sessionFolders(space, terminals) {
  const out = [space.folder ?? ""];
  for (const t of spaceTerminals(space, terminals)) {
    const l = t.labels ?? {};
    if (l["herdr.folder"]) out.push(l["herdr.folder"]);
    for (const f of String(l["herdr.folders"] ?? "").split(":")) if (f) out.push(f);
  }
  return [...new Set(out)];
}

/** The OpenSpec change a session works on: the first of its terminals with a `herdr.change`
 *  label, as `{ machine, change, folder }`, where `folder` is that terminal's `herdr.folder`,
 *  else the space's folder. Null without such a terminal. */
export function sessionChange(space, terminals) {
  const t = spaceTerminals(space, terminals).find((x) => x.labels?.["herdr.change"]);
  if (!t) return null;
  return { machine: space.machine ?? null, change: t.labels["herdr.change"], folder: t.labels["herdr.folder"] || space.folder || "" };
}

/** The tasks.md of a change, relative to the folder it is read in. */
export const tasksPath = (change) => `openspec/changes/${change}/tasks.md`;

/** A tasks.md's checkboxes: `{ done, total }`, `- [x]` (or `- [X]`) counting as done. */
export function countTasks(markdown) {
  let done = 0, total = 0;
  for (const line of String(markdown ?? "").split("\n")) {
    const box = /^\s*- \[([ xX])\]/.exec(line);
    if (!box) continue;
    total++;
    if (box[1] !== " ") done++;
  }
  return { done, total };
}

/** Resolves a folder to its repository, run as `sh -c ROOT_SCRIPT sh <folder>` on the folder's
 *  machine. It prints `$HOME`, then for the nearest folder upwards holding `.jj` (checked first)
 *  or `.git`: the kind (`jj` or `git`), that folder, and the content of `.jj/repo` or `.git`
 *  when that is a file (a jj workspace's or a git worktree's pointer to the main repository).
 *  It prints only `$HOME` outside a repository or for a folder it cannot enter. Symlinks in
 *  the folder are resolved, so a project and a session reach the same path. */
export const ROOT_SCRIPT = `d=$1
case $d in "" | "~") d=$HOME ;; "~/"*) d=$HOME/\${d#??} ;; esac
printf '%s\\n' "$HOME"
cd "$d" 2>/dev/null || exit 0
d=$(pwd -P)
while :; do
  if [ -d "$d/.jj" ]; then printf 'jj\\n%s\\n' "$d"; if [ -f "$d/.jj/repo" ]; then cat "$d/.jj/repo"; fi; exit 0; fi
  if [ -e "$d/.git" ]; then printf 'git\\n%s\\n' "$d"; if [ -f "$d/.git" ]; then cat "$d/.git"; fi; exit 0; fi
  if [ "$d" = / ]; then exit 0; fi
  d=$(dirname "$d")
done`;

/** "/a/b/../c/./d" -> "/a/c/d". Absolute paths only. */
export function normalize(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}

/** Reads ROOT_SCRIPT's output: `{ home, root, top }`, where `root` is the main repository's
 *  folder (a jj workspace's or a git worktree's main repository) and `top` the checkout the
 *  folder lies in (the workspace or worktree itself); both null outside a repository. */
export function parseRoot(stdout) {
  const [home = "", kind = "", top = "", ...rest] = String(stdout ?? "").split("\n");
  const pointer = rest.join("\n").trim();
  if (kind === "jj") {
    if (!pointer) return { home, root: top, top };
    const repo = pointer.startsWith("/") ? normalize(pointer) : normalize(`${top}/.jj/${pointer}`);
    const main = /^(.*)\/\.jj\/repo$/.exec(repo);
    return { home, root: main ? main[1] || "/" : top, top };
  }
  if (kind === "git") {
    const dir = /^gitdir:\s*(.+)$/m.exec(pointer)?.[1]?.trim();
    if (!dir) return { home, root: top, top };
    const gitdir = dir.startsWith("/") ? normalize(dir) : normalize(`${top}/${dir}`);
    const cut = gitdir.indexOf("/.git/worktrees/");
    return { home, root: cut >= 0 ? gitdir.slice(0, cut) || "/" : top, top };
  }
  return { home, root: null, top: null };
}

/** The key a repository is matched by: its machine and its main folder. */
export const repoKey = (machine, root) => JSON.stringify([machine ?? null, root]);

/** The projects a session works in, in the projects' order. `roots`: the repo keys its
 *  folders resolved to; `projectRoot(project)`: the project's resolved root, or null/undefined
 *  while unknown. */
export function matchProjects(projects, roots, projectRoot) {
  const keys = new Set(roots);
  return projects.filter((p) => {
    const root = projectRoot(p);
    return Boolean(root) && keys.has(repoKey(p.machine, root));
  });
}

/** The repositories a session works in, as wb-side publishes them (repo-view.js): first the
 *  matched projects in the projects' order, then the repositories no project names, in the
 *  order of the session's folders. Each is `{ project, machine, folder, root, label }`:
 *  `project` the project's id (null for none), `folder` the checkout the session works in
 *  there, `root` the main repository and `label` the folder with `home` as `~`. The checkout is
 *  the first of the session's folders in a workspace or worktree of that repository, else the
 *  first terminal folder in it, else the space's folder. `resolved`: the
 *  session's folders in sessionFolders order (the space's first), each parseRoot's result or
 *  undefined while it is read; `projectRoot` as in matchProjects. A repository shows up once. */
export function workingRepos(machine, resolved, projects, projectRoot, home) {
  const m = machine ?? null;
  const checkout = new Map();
  const labelled = [...resolved.slice(1), ...resolved.slice(0, 1)];
  for (const r of [...labelled.filter((x) => x?.top && x.top !== x.root), ...labelled]) {
    if (r?.root && !checkout.has(r.root)) checkout.set(r.root, r.top || r.root);
  }
  const entry = (project, root) => {
    const folder = checkout.get(root);
    return { project, machine: m, folder, root, label: tildify(folder, home) };
  };
  const out = [], seen = new Set();
  for (const p of matchProjects(projects, [...checkout.keys()].map((root) => repoKey(m, root)), projectRoot)) {
    const root = projectRoot(p);
    if (!seen.has(root)) { seen.add(root); out.push(entry(p.id, root)); }
  }
  for (const r of resolved) {
    if (r?.root && !seen.has(r.root)) { seen.add(r.root); out.push(entry(null, r.root)); }
  }
  return out;
}

/** A git remote's GitHub page, or null for a remote not on github.com. */
export function githubUrl(remote) {
  const m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https?:\/\/(?:[^@/\s]+@)?github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/
    .exec(String(remote ?? "").trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/** Finds the remote, run as `sh -c REMOTE_SCRIPT sh <folder>` on the project's machine: git's
 *  `origin`, else the `origin` jj lists. `~` and "" mean home, as in ROOT_SCRIPT. */
export const REMOTE_SCRIPT = `d=$1
case $d in "" | "~") d=$HOME ;; "~/"*) d=$HOME/\${d#??} ;; esac
git -C "$d" remote get-url origin 2>/dev/null || jj -R "$d" git remote list 2>/dev/null | awk '$1 == "origin" { print $2 }'`;

/** "/home/me/code/x" -> "~/code/x" when `home` is "/home/me"; "" is home. */
export function tildify(path, home) {
  if (!path) return "~";
  if (home && (path === home || path.startsWith(`${home}/`))) return `~${path.slice(home.length)}`;
  return path;
}

/** A folder's last part ("~/code/devkit" -> "devkit"); "" for home. */
export function basename(folder) {
  const trimmed = String(folder ?? "").replace(/\/+$/, "");
  if (!trimmed || trimmed === "~") return "";
  return trimmed.split("/").pop();
}

/** A project as stored, from the dialog's fields: the name defaults to the folder's last part
 *  (else "home"), a blank machine is this computer, and a blank icon is none (null). */
export function projectFrom({ id, name, machine, folder, color, icon }) {
  const f = String(folder ?? "").trim();
  return { id, name: String(name ?? "").trim() || basename(f) || "home", machine: machine || null, folder: f, color, icon: icon || null };
}

/** The name a project gets for a blank Name field: the folder's last part, else "home". */
export const defaultName = (folder) => basename(String(folder ?? "").trim()) || "home";

/** A typed folder as the folder to list and the last segment to complete: "~/co" ->
 *  `{ parent: "~/", segment: "co" }`, "code" -> `{ parent: "", segment: "code" }` ("" lists
 *  home). Null for "~" alone, which names home without a segment to complete. */
export function splitPath(typed) {
  const text = String(typed ?? "");
  if (text === "~") return null;
  const cut = text.lastIndexOf("/") + 1;
  return { parent: text.slice(0, cut), segment: text.slice(cut) };
}

/** Lists the folders in `$1` whose names start with `$2`, run as
 *  `sh -c FOLDERS_SCRIPT sh <parent> <segment>` on the project's machine. `~` and "" mean
 *  home as in ROOT_SCRIPT; a relative parent starts at home. The glob leaves hidden folders
 *  out unless the segment starts with ".". Prints at most 50 names, one per line. */
export const FOLDERS_SCRIPT = `cd "$HOME" 2>/dev/null
d=$1
case $d in "" | "~" | "~/") d=$HOME ;; "~/"*) d=$HOME/\${d#??} ;; esac
cd "$d" 2>/dev/null || exit 0
for f in "$2"*; do if [ -d "$f" ]; then printf '%s\\n' "$f"; fi; done | head -n 50`;

/** The subfolder names FOLDERS_SCRIPT printed that complete `segment`: those starting with
 *  it, never "." or "..", hidden ones only for a segment starting with ".", sorted, at most
 *  `most`. */
export function matchFolders(stdout, segment, most = 8) {
  const seg = String(segment ?? "");
  const names = String(stdout ?? "").split("\n").filter((n) => n && n !== "." && n !== ".."
    && n.startsWith(seg) && (seg.startsWith(".") || !n.startsWith(".")));
  return [...new Set(names)].sort().slice(0, most);
}

/** The folder after accepting a completion: the parent, the name and a "/", so the next level
 *  completes. */
export const completeFolder = (parent, name) => `${parent}${name}/`;

/** The icon names in an `ls` of herdr's icons folder: the stems of its `.svg` files, sorted. */
export function iconNames(stdout) {
  return String(stdout ?? "").split("\n").map((n) => n.trim()).filter((n) => n.endsWith(".svg"))
    .map((n) => n.slice(0, -4)).filter(Boolean).sort();
}

/** The icons whose name contains `query`, ignoring case; all of them for a blank query. */
export function filterIcons(names, query) {
  const q = String(query ?? "").trim().toLowerCase();
  return q ? names.filter((n) => n.toLowerCase().includes(q)) : names;
}

/** `list` with the item at `from` moved to index `to`; the same items when either is out of
 *  range or they are equal. */
export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const out = [...list];
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

/** A new session's placeholder bookmark: "s-" and the time in seconds, base 36 ("s-tbq0rk").
 *  The agent renames the bookmark later; the session folder keeps this name. */
export const sessionBookmark = (now) => `s-${Math.floor(now / 1000).toString(36)}`;

/** Starts a session on a project, run as `sh -c ADOPT_SCRIPT sh <folder> <bookmark>` on the
 *  project's machine: muster gives the folder's repository a workspace on a new bookmark,
 *  then lists its sessions as JSON on stdout; adopt's own report goes to stderr.
 *  `~` and "" mean home, as in ROOT_SCRIPT. */
export const ADOPT_SCRIPT = `d=$1
case $d in "" | "~") d=$HOME ;; "~/"*) d=$HOME/\${d#??} ;; esac
cd "$d" || exit 1
muster adopt "$2" --no-handoff </dev/null >&2 || exit
exec muster ls --json`;

/** The first workspace folder of `bookmark`'s session in `muster ls --json` output, null
 *  without one. */
export function adoptedFolder(stdout, bookmark) {
  let sessions;
  try { sessions = JSON.parse(String(stdout ?? "")); } catch { return null; }
  if (!Array.isArray(sessions)) return null;
  return sessions.find((s) => s?.bookmark === bookmark)?.workspaces?.[0]?.path || null;
}
