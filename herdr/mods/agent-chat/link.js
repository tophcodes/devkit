// Opens the files and links that terminals print. An image, a Markdown file or a text file opens in
// a dialog drawn by main.js: the Markdown file with its relative images in place, the text file
// read-only with syntax colours. Binary and unknown types open in the system viewer: `open` on
// macOS, `xdg-open` elsewhere. A file on another machine is copied
// through herdr-core first. Copies land in <herdr-app home>/cache/remote-links/, because image()
// draws files under the herdr-app home only. A loopback URL from another machine's terminal opens
// against that machine's hostname, which the tailnet resolves; the dev server there has to listen
// on more than loopback. URLs from local terminals pass to the next handler. Every failure shows
// a notification, so a click never ends without a visible result.
import { appHome, exec, hc, notify, openOverlay, readTextFile } from "herdr";
import { fileSize, resolvePath, splitImages, svgSize } from "./markdown.js";
import { isTextPath, languageOf, looksBinary } from "./text.js";

// herdr-core's machine.exec keeps the first 8 MiB of a program's output and drops the rest, so a
// remote copy larger than that is refused before it starts.
const MAX_BYTES = 8 << 20;
// readTextFile reads at most 1 MiB; a larger Markdown or text file opens in the system viewer.
const MAX_TEXT = 1 << 20;
// A link handler has 30 seconds to answer; a copy has to end before that.
const COPY_SECONDS = 20;
// tar writes a 512-byte header per file and pads its data to 512 bytes.
const tarBytes = (size) => 512 + Math.ceil(size / 512) * 512;
// Cached copies older than this many minutes are removed on the next copy.
const KEEP_MINUTES = 24 * 60;
const MOD = "remote-links";
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const MARKDOWN = /\.(md|markdown)$/i;

export async function handleLink({ link, source }) {
  if (link.kind === "url" && !source.machine) return "pass";
  try {
    if (link.kind === "url") await openUrl(link.url, source.machine);
    else await openFile(link, source);
  } catch (e) {
    notify({ title: "Open file", body: String(e?.message ?? e), level: "error" });
  }
  return "handled";
}

async function openUrl(url, machine) {
  const listed = await hc(["machine", "ls", "--json"]);
  if (listed.code !== 0) throw new Error(`hc machine ls: ${listed.stderr.trim()}`);
  const host = JSON.parse(listed.stdout).machines.find((m) => m.name === machine)?.host;
  if (!host) throw new Error(`No machine named ${machine}`);
  await systemOpen(url.replace(/^(https?:\/\/)(\[::1\]|[^/:]+)/, `$1${host}`));
}

async function openFile(link, { machine, cwd }) {
  const path = link.path ?? decodeURIComponent(link.raw.replace(/^file:\/\/[^/]*/, "")).replace(/(:\d+){1,2}$/, "");
  const file = await copyable(machine, path, cwd);
  const where = machine ? `${machine}:${file.path}` : file.path;

  if (MARKDOWN.test(file.path) && file.size <= MAX_TEXT) return showMarkdown(machine, file.path, where);
  if (isTextPath(file.path) && file.size <= MAX_TEXT && (await showText(machine, file.path, where))) return;
  if (IMAGE.test(file.path)) {
    const copy = await copyIn(machine, [file.path]);
    const [size] = await imageSizes([copy.local(file.path)]);
    openOverlay({
      mod: MOD,
      kind: "dialog",
      width: size ? Math.min(size.w + 32, 1400) : 0.8,
      height: size ? Math.min(size.h + 72, 1000) : 0.8,
      props: { title: where, image: { src: copy.src(file.path), size } },
    });
    return;
  }
  await systemOpen(machine ? (await copyIn(machine, [file.path])).local(file.path) : file.path);
}

// The file at a path on the machine (null: this one) as `{ path, size }` with an absolute path.
// Throws when it is missing, no regular file, or too large to copy from another machine.
async function copyable(machine, path, cwd) {
  const [file] = await probe(machine, [path], path.startsWith("/") ? undefined : cwd ?? undefined);
  const where = machine ? `${machine}:${file.path}` : file.path;
  if (file.error) throw new Error(`${where} ${file.error}`);
  if (machine && file.size > MAX_BYTES) {
    throw new Error(`${where} has ${mib(file.size)} MiB; herdr-core copies at most ${mib(MAX_BYTES)} MiB`);
  }
  return file;
}

// The file at an absolute path on the machine (null: this one) as a path on this machine: the file
// itself, or a fresh copy in the cache when it lies on another machine.
export async function localPath(machine, path) {
  const file = await copyable(machine, path);
  return machine ? (await copyIn(machine, [file.path])).local(file.path) : file.path;
}

// The file at an absolute path on the machine (null: this one), copied into the cache, as the path
// relative to the herdr-app home that image() takes. A local file gets copied too: image() draws
// files under the herdr-app home only.
export async function cachedImage(machine, path) {
  const file = await copyable(machine, path);
  return (await copyIn(machine, [file.path])).src(file.path);
}

async function showMarkdown(machine, path, where) {
  const text = await readTextFile(path, { on: machine });
  if (text === null) throw new Error(`${where} could not be read`);
  const parts = splitImages(text);
  const dir = path.replace(/\/[^/]*$/, "");
  const refs = [...new Set(parts.filter((p) => p.ref).map((p) => resolvePath(dir, p.ref)))];
  const found = refs.length ? await probe(machine, refs) : [];
  const byRef = new Map(refs.map((r, i) => [r, found[i]]));

  // Images are taken in reading order; a remote one that would pass the copy limit is left out.
  const take = [];
  let budget = MAX_BYTES;
  for (const f of found) {
    if (f.error || take.includes(f.path)) continue;
    if (!IMAGE.test(f.path)) f.error = "is no image";
    else if (machine && tarBytes(f.size) > budget) f.error = `has ${mib(f.size)} MiB, more than the copy limit leaves`;
    else {
      budget -= tarBytes(f.size);
      take.push(f.path);
    }
  }
  const copy = take.length ? await copyIn(machine, take) : null;
  const sizes = copy ? await imageSizes(take.map((p) => copy.local(p))) : [];

  const shown = parts.map((p) => {
    if (!p.ref) return p;
    const f = byRef.get(resolvePath(dir, p.ref));
    if (f.error) return { alt: p.alt, missing: `${p.ref} ${f.error}` };
    return { alt: p.alt, src: copy.src(f.path), size: sizes[take.indexOf(f.path)] };
  });
  openOverlay({ mod: MOD, kind: "dialog", width: 0.8, height: 0.85, props: { title: where, markdown: shown } });
}

// Opens the file read-only in the dialog. Returns false when its first KiB holds a NUL byte or it
// is no valid text, so the caller hands it to the system viewer.
async function showText(machine, path, where) {
  let text;
  try {
    text = await readTextFile(path, { on: machine });
  } catch {
    return false;
  }
  if (text === null) throw new Error(`${where} could not be read`);
  if (looksBinary(text)) return false;
  openOverlay({
    mod: MOD,
    kind: "dialog",
    width: 0.8,
    height: 0.85,
    props: { title: where, text: { value: text, language: languageOf(path) } },
  });
  return true;
}

// Resolves each path on the machine (null: this one) to `{ path, size }` with an absolute path, or
// `{ path, error }`. One run serves every path; the script runs under Linux and macOS.
async function probe(machine, paths, cwd) {
  const script = `for p; do
  if [ -f "$p" ]; then printf 'ok\\t%s\\t%s\\n' "$(wc -c <"$p" | tr -d ' ')" "$(realpath -- "$p")"
  elif [ -e "$p" ]; then printf 'no\\tis no regular file\\t%s\\n' "$p"
  else printf 'no\\tdoes not exist\\t%s\\n' "$p"; fi
done`;
  const r = await exec("sh", ["-c", script, "sh", ...paths], { on: machine, cwd });
  if (r.code !== 0) throw new Error(`${machine ?? "this machine"}: ${r.stderr.trim() || `exit ${r.code}`}`);
  return r.stdout.trimEnd().split("\n").map((line) => {
    const [state, info, path] = line.split("\t");
    return state === "ok" ? { path, size: Number(info) } : { path, error: info };
  });
}

// Copies absolute paths from the machine (null: this one) into a fresh folder of the cache, in one
// tar stream. Each click gets its own folder: image() keeps showing the first file it loaded from a
// path, so a reused path would show an old copy. Returns where each copy lies: `local` as an
// absolute path, `src` relative to the herdr-app home for image().
async function copyIn(machine, paths) {
  const cache = `cache/${MOD}`;
  const dir = `${cache}/${machine ?? "local"}/${Date.now()}`;
  const script = `set -e
c=$1 d=$2 m=$3 t=$4 k=$5; shift 5
find "$c" -mindepth 2 -maxdepth 2 -mmin +"$k" -exec rm -rf -- {} + 2>/dev/null || true
mkdir -p -- "$d"
if [ -n "$m" ]; then hc exec --timeout "$t" --on "$m" -- tar -cf - -C / "$@" >"$d.tar"
else tar -cf - -C / "$@" >"$d.tar"; fi
tar -xf "$d.tar" -C "$d"
rm -f -- "$d.tar"`;
  const home = appHome();
  const args = [`${home}/${cache}`, `${home}/${dir}`, machine ?? "", String(COPY_SECONDS), String(KEEP_MINUTES)];
  const r = await exec("sh", ["-c", script, "sh", ...args, ...paths.map((p) => p.slice(1))], {
    timeout: (COPY_SECONDS + 5) * 1000,
  });
  if (r.code !== 0 || r.stderr.includes("[hc]")) {
    throw new Error(`Copy from ${machine ?? "this machine"} failed: ${r.stderr.trim() || `exit ${r.code}`}`);
  }
  return { local: (p) => `${home}/${dir}${p}`, src: (p) => `${dir}${p}` };
}

// The pixel size of each local image, or null where it is unknown: `file` reads raster images, an
// SVG's own attributes give its size.
async function imageSizes(paths) {
  let described = [];
  try {
    const r = await exec("file", ["-b", "--", ...paths]);
    if (r.code === 0) described = r.stdout.split("\n");
  } catch {
    // Without `file`, raster images get the viewer's default size.
  }
  return Promise.all(paths.map(async (p, i) => (/\.svg$/i.test(p) ? svgSize(await readTextFile(p)) : fileSize(described[i]))));
}

let opener = null;

// Opens a file or URL with the system viewer of the window's machine.
async function systemOpen(target) {
  if (!opener) {
    const r = await exec("uname", ["-s"]);
    opener = r.stdout.trim() === "Darwin" ? "open" : "xdg-open";
  }
  const r = await exec(opener, [target], { timeout: 10000 });
  if (r.code !== 0) throw new Error(`${opener} ${target}: ${r.stderr.trim() || `exit ${r.code}`}`);
}

const mib = (bytes) => (Number(bytes) / (1 << 20)).toFixed(1);
