// A repository's GitHub page from its `origin` remote. Nothing here touches herdr, so it runs
// under `node`.

/** A git remote's GitHub page, or null for a remote not on github.com. */
export function githubUrl(remote) {
  const m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https?:\/\/(?:[^@/\s]+@)?github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/
    .exec(String(remote ?? "").trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/** Finds the remote, run as `sh -c REMOTE_SCRIPT sh <folder>` on the project's machine: git's
 *  `origin`, else the `origin` jj lists. `~` and "" mean home. */
export const REMOTE_SCRIPT = `d=$1
case $d in "" | "~") d=$HOME ;; "~/"*) d=$HOME/\${d#??} ;; esac
git -C "$d" remote get-url origin 2>/dev/null || jj -R "$d" git remote list 2>/dev/null | awk '$1 == "origin" { print $2 }'`;
