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

/** Reads ROOT_SCRIPT's output: `{ home, root }`, where `root` is the main repository's folder
 *  (a jj workspace's or a git worktree's main repository), null outside a repository. */
export function parseRoot(stdout) {
  const [home = "", kind = "", top = "", ...rest] = String(stdout ?? "").split("\n");
  const pointer = rest.join("\n").trim();
  if (kind === "jj") {
    if (!pointer) return { home, root: top };
    const repo = pointer.startsWith("/") ? normalize(pointer) : normalize(`${top}/.jj/${pointer}`);
    const main = /^(.*)\/\.jj\/repo$/.exec(repo);
    return { home, root: main ? main[1] || "/" : top };
  }
  if (kind === "git") {
    const dir = /^gitdir:\s*(.+)$/m.exec(pointer)?.[1]?.trim();
    if (!dir) return { home, root: top };
    const gitdir = dir.startsWith("/") ? normalize(dir) : normalize(`${top}/${dir}`);
    const cut = gitdir.indexOf("/.git/worktrees/");
    return { home, root: cut >= 0 ? gitdir.slice(0, cut) || "/" : top };
  }
  return { home, root: null };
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
 *  (else "home"), a blank machine is this computer, and `icon` stays null. */
export function projectFrom({ id, name, machine, folder, color }) {
  const f = String(folder ?? "").trim();
  return { id, name: String(name ?? "").trim() || basename(f) || "home", machine: machine || null, folder: f, color, icon: null };
}
