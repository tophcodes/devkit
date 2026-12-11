// The file paths and URLs a Claude Code session sent, read from its transcript. Pure (no gpui):
// artifacts.test.mjs runs it in node, and READ against real files.
//
// A transcript is JSON Lines, one record per line. The assistant's records have
// `type: "assistant"`, an ISO `timestamp` and `message.content`, an array of blocks; only the
// `text` blocks count. Tool calls, tool results and user messages are left out.

// The shell script `exec` runs on the session's machine as `sh -c READ sh <file> <offset>`. It
// prints the machine's home, the offset it read from (0 again when the file shrank), the
// complete lines after the offset that may hold an assistant text block, and how many bytes
// those complete lines span. A trailing line without its newline is still being written and is
// left for the next read. awk counts bytes under LC_ALL=C; it runs on Linux and macOS.
export const READ = `f=$1 off=$2
if [ ! -f "$f" ]; then printf 'missing\\n'; exit 0; fi
size=$(wc -c <"$f" | tr -d ' ')
[ "$size" -ge "$off" ] || off=0
printf 'home\\t%s\\nstart\\t%s\\n' "$HOME" "$off"
tail -c +"$((off + 1))" "$f" | head -c "$((size - off))" | LC_ALL=C awk -v total="$((size - off))" '
{ n += length($0) + 1; if (n > total) { n -= length($0) + 1; exit } }
index($0, "\\"role\\":\\"assistant\\"") && index($0, "\\"type\\":\\"text\\"") { print }
END { printf "end\\t%d\\n", n }'`;

/** READ's output as `{ missing }` or `{ home, start, end, lines }`: `end` is the offset the next
 *  read starts at. */
export function parseRead(stdout) {
  const out = { missing: false, home: null, start: 0, end: 0, lines: [] };
  for (const line of stdout.split("\n")) {
    if (line === "missing") out.missing = true;
    else if (line.startsWith("{")) out.lines.push(line);
    else if (line.startsWith("home\t")) out.home = line.slice(5);
    else if (line.startsWith("start\t")) out.start = Number(line.slice(6));
    else if (line.startsWith("end\t")) out.end = out.start + Number(line.slice(4));
  }
  return out;
}

/** The Claude session id a transcript path names: its file name without `.jsonl`. */
export const sessionOf = (path) => (path ?? "").split("/").pop().replace(/\.jsonl$/, "");

// A URL runs to whitespace or a character that cannot stand unescaped in one.
const URL = /https?:\/\/[^\s<>"'`{}|\\^[\]]+/g;
// A path starts with `/` or `~/` after the start of the text, whitespace or an opening
// character, and runs over letters, digits and the punctuation file names commonly use.
const PATH = /(^|[\s`'"(<[{=:,])(~?(?:\/[\p{L}\p{N}._@%+~-]+)+)/gu;
// A file's name has a stem and an extension. A bare dot-name (`.aws`, `.bashrc`) may be a
// folder and stays out.
const FILE_NAME = /^\.?[^/.][^/]*\.[A-Za-z0-9]+$/;
// A URL's host is a name, an IPv4 or a bracketed IPv6 address; placeholders like `$HOST` are no host.
const URL_HOST = /^https?:\/\/(?:\[[0-9A-Fa-f:]+\]|[\p{L}\p{N}.-]+)(?::\d+)?(?:[/?#]|$)/u;
// A code span that holds nothing but one path, which may contain spaces.
const CODE_SPAN = /`([^`\n]+)`/g;
const SPAN_PATH = /^~?(?:\/[\p{L}\p{N}._@%+~ -]+)+(?::\d+){0,2}$/u;

/** Removes trailing punctuation and markdown emphasis, and a closing parenthesis the URL did
 *  not open. */
function trimUrl(url) {
  for (;;) {
    const before = url;
    url = url.replace(/[.,;:!?*_'"]+$/, "");
    if (url.endsWith(")") && (url.match(/\)/g) ?? []).length > (url.match(/\(/g) ?? []).length) url = url.slice(0, -1);
    if (url === before) return url;
  }
}

// Trailing punctuation goes, and a `:line` or `:line:column` suffix.
const trimPath = (path) => path.replace(/[.,;:!?*_]+$/, "").replace(/(:\d+){1,2}$/, "");
const isFile = (path) => FILE_NAME.test(path.split("/").pop());

/** The URLs and file paths in a text, in the order they appear, each once. */
export function extract(text) {
  const found = [];
  const add = (at, target) => { if (!found.some((f) => f.target === target)) found.push({ at, target }); };
  // A code span with a whole path is taken as is, and blanked so the scan below skips it.
  let rest = text.replace(CODE_SPAN, (span, inner, at) => {
    if (!SPAN_PATH.test(inner)) return span;
    const path = trimPath(inner);
    if (isFile(path)) add(at, path);
    return " ".repeat(span.length);
  });
  rest = rest.replace(URL, (url, at) => {
    const target = trimUrl(url);
    if (URL_HOST.test(target)) add(at, target);
    return " ".repeat(url.length);
  });
  for (const m of rest.matchAll(PATH)) {
    const path = trimPath(m[2]);
    if (isFile(path)) add(m.index + m[1].length, path);
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.target);
}

/** One transcript line's entries as `{ target, kind, at }`, `at` in epoch ms. A path starting
 *  with `~/` is expanded with `home` when it is known. Lines that are no assistant record of
 *  the main conversation, or no valid JSON, give none. */
export function entriesOf(line, home) {
  let record;
  try {
    record = JSON.parse(line);
  } catch {
    return [];
  }
  if (record?.type !== "assistant" || record.isSidechain || record.message?.role !== "assistant") return [];
  const content = record.message.content;
  if (!Array.isArray(content)) return [];
  const at = Date.parse(record.timestamp) || 0;
  return content
    .filter((b) => b?.type === "text" && typeof b.text === "string")
    .flatMap((b) => extract(b.text))
    .map((target) => (/^https?:\/\//.test(target) ? { target, kind: "url", at } : { target: absolute(target, home), kind: "file", at }));
}

/** The entries read so far: `byTarget` maps each target to its latest mention, `seq` counts
 *  mentions so that the order within one message holds. */
export const emptyList = () => ({ byTarget: new Map(), seq: 0 });

/** Adds entries to the list. A target seen again moves to its latest mention. Returns the list. */
export function merge(list, entries) {
  for (const e of entries) {
    const old = list.byTarget.get(e.target);
    if (!old || e.at >= old.at) list.byTarget.set(e.target, { ...e, seq: list.seq });
    list.seq++;
  }
  return list;
}

/** The entries, newest mention first. */
export const newestFirst = (list) => [...list.byTarget.values()].sort((a, b) => b.at - a.at || b.seq - a.seq);

/** The shared-state key of a session's pins: its machine ("" here) and Claude session id. */
export const pinKey = (machine, session) => `${machine ?? ""}:${session}`;

/** Pins `target` in `pins` (the shared state's value) for the key, or unpins it. Returns the
 *  new value; a session without pins drops out. */
export function togglePin(pins, key, target) {
  const all = pins && typeof pins === "object" && !Array.isArray(pins) ? { ...pins } : {};
  const list = Array.isArray(all[key]) ? all[key] : [];
  const next = list.includes(target) ? list.filter((t) => t !== target) : [...list, target];
  if (next.length) all[key] = next;
  else delete all[key];
  return all;
}

/** How a row shows a target: `dir` the leading part, `name` the part to emphasise (a file's name,
 *  a URL's host) and `tail` what follows it. A path under `home` starts with `~`, a URL loses
 *  its scheme. */
export function display(target, home) {
  const url = target.match(/^https?:\/\/([^/?#]+)(.*)$/);
  if (url) return { dir: "", name: url[1], tail: url[2] };
  const path = home && (target === home || target.startsWith(`${home}/`)) ? `~${target.slice(home.length)}` : target;
  const cut = path.lastIndexOf("/") + 1;
  return { dir: path.slice(0, cut), name: path.slice(cut), tail: "" };
}

/** A target as the machine's absolute path: `~` expands to `home`. */
export const absolute = (target, home) => (target.startsWith("~/") && home ? `${home}${target.slice(1)}` : target);

/** How long ago `at` was, short: "now", "3m", "2h", "5d". */
export function ago(at, now) {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
