// The command that prints a range's diff, and how its output splits into files. Nothing here
// touches the app, so it runs under `node` (patch.test.mjs). The caller runs the command with
// `exec(command.cmd, command.args, { on: machine })`, so the diff runs on the repository's
// machine.

// A root with `.jj` is diffed with `jj diff --git`, which reads the working copy as of jj's last
// snapshot and adds no operation; any other root with `git diff`, untracked files included when
// `to` is empty.
//   $1: the repository root, $2: from, $3: to (empty: the working copy), $4: the path relative to
//   the root (empty: every file), $5: the same path as a jj fileset.
const DIFF = `root=$1 from=$2 to=$3 path=$4 fileset=$5
if [ -d "$root/.jj" ] && command -v jj >/dev/null 2>&1; then
  exec jj -R "$root" --ignore-working-copy --color=never diff --git --from "$from" --to "\${to:-@}" \${fileset:+"$fileset"}
fi
cd "$root" || exit 1
g() { git --no-optional-locks --literal-pathspecs -c core.quotePath=false -c core.fsmonitor=false "$@"; }
g diff --no-ext-diff --no-textconv --no-color -M "$from" \${to:+"$to"} -- \${path:+"$path"} || exit
[ -n "$to" ] && exit 0
g ls-files -z --others --exclude-standard -- \${path:+"$path"} | xargs -0 -n 1 sh -c '
  [ -n "$1" ] || exit 0
  git --no-optional-locks -c core.quotePath=false diff --no-index --no-ext-diff --no-textconv --no-color -- /dev/null "$1"
  [ $? -le 1 ]' untracked`;

// A path as a jj fileset that names exactly that file, relative to the root.
const fileset = (path) => `root-file:"${path.replace(/[\\"]/g, "\\$&")}"`;

/** The diff of `diff-view`'s props as `{ cmd, args }`: `root` the repository root, `from` a
 *  commit, `to` a commit or null for the working copy, `path` a file relative to the root or
 *  null for every file. */
export function command({ root, from, to = null, path = null }) {
  return { cmd: "sh", args: ["-c", DIFF, "diff-view", root, from, to ?? "", path ?? "", path ? fileset(path) : ""] };
}

// A path as git prints it in a header: quoted with C escapes when it holds special characters.
function unquote(text) {
  if (!text.startsWith('"')) return text;
  const map = { n: "\n", t: "\t", '"': '"', "\\": "\\" };
  return text.slice(1, -1).replace(/\\(.)/g, (_, c) => map[c] ?? c);
}

// A path from a "--- " or "+++ " line. git ends one holding a space with a tab.
const side = (line, prefix) => unquote(line.slice(4).replace(/\t$/, "")).replace(prefix, "");

// The new path of one file's diff, the old one when it was renamed, and how it changed.
function describe(lines) {
  let mark = "M", path = null, from = null, minus = null;
  for (const line of lines) {
    if (line.startsWith("@@")) break;
    if (line.startsWith("new file mode")) mark = "A";
    else if (line.startsWith("deleted file mode")) mark = "D";
    else if (line.startsWith("rename from ")) { mark = "R"; from = unquote(line.slice(12)); }
    else if (line.startsWith("rename to ")) path = unquote(line.slice(10));
    else if (line.startsWith("--- ") && line !== "--- /dev/null") minus = side(line, /^a\//);
    else if (line.startsWith("+++ ") && line !== "+++ /dev/null") path ??= side(line, /^b\//);
  }
  path ??= minus;
  if (!path) {
    // Only the header names the file (a binary file, a mode change): "a/<path> b/<path>".
    const head = lines[0].slice("diff --git ".length);
    const half = head.slice(Math.floor(head.length / 2) + 1);
    path = unquote(half).replace(/^b\//, "");
  }
  return { path, from, mark };
}

/** The diff split into files, in the order printed: [{ path, from, mark, text }]. `mark` is
 *  "A", "M", "D" or "R" (`from`: the old path of a rename), `text` that file's part. */
export function files(text) {
  const parts = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) parts.push([line]);
    else parts[parts.length - 1]?.push(line);
  }
  return parts.map((lines) => ({ ...describe(lines), text: lines.join("\n") }));
}
