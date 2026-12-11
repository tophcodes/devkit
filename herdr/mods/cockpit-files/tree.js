// The cockpit's file tree as plain data. Nothing here touches the app, so it runs under `node`
// (tree.test.mjs).

/** The commit `root` stood at before the agent's first write into it, from the `herdr.bases`
 *  label (`<root>=<commit>` joined by ":"), or null before that write. When jj recorded the
 *  parents of an empty working copy (`<a>,<b>`), the first one. */
export function baseOf(label, root) {
  for (const entry of (label ?? "").split(":")) {
    const cut = entry.lastIndexOf("=");
    if (cut > 0 && entry.slice(0, cut) === root) return entry.slice(cut + 1).split(",")[0] || null;
  }
  return null;
}

/** For each folder ("" is the root), its deleted children: name -> is a folder. A deleted file
 *  is in the tree although it is no longer on disk. */
export function deletedIndex(changes) {
  const index = new Map();
  for (const [path, kind] of changes) {
    if (kind !== "D") continue;
    const parts = path.split("/");
    parts.forEach((name, i) => {
      const folder = parts.slice(0, i).join("/");
      if (!index.has(folder)) index.set(folder, new Map());
      if (!index.get(folder).has(name)) index.get(folder).set(name, i < parts.length - 1);
    });
  }
  return index;
}

/** For each folder, the kinds of change somewhere below it. */
export function folderKinds(changes) {
  const out = new Map();
  for (const [path, kind] of changes) {
    for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) {
      const folder = path.slice(0, i);
      if (!out.has(folder)) out.set(folder, new Set());
      out.get(folder).add(kind);
    }
  }
  return out;
}

/** The visible tree, flattened in display order: [{ path, name, dir, depth, open, kind }], at
 *  most `max` rows. `entries`: folder -> [{ name, dir }] as read from disk; `open`: the
 *  expanded folders; `changes`: path -> "A" | "M" | "D" | "R". A folder's kind is the one kind
 *  of change below it, "M" when there are several. Folders come first, then by name. */
export function flatten({ entries, open, changes, max = 5000 }) {
  const deleted = deletedIndex(changes), kinds = folderKinds(changes), out = [];
  const kindOf = (path, dir) => {
    if (!dir) return changes.get(path) ?? null;
    const k = kinds.get(path);
    return !k ? null : k.size === 1 ? [...k][0] : "M";
  };
  const walk = (prefix, depth) => {
    const seen = new Map();
    for (const e of entries.get(prefix) ?? []) seen.set(e.name, e.dir);
    for (const [name, dir] of deleted.get(prefix) ?? []) if (!seen.has(name)) seen.set(name, dir);
    const children = [...seen].sort(([a, ad], [b, bd]) => Number(bd) - Number(ad) || a.localeCompare(b));
    for (const [name, dir] of children) {
      if (out.length >= max) return;
      const path = prefix ? `${prefix}/${name}` : name;
      const isOpen = dir && open.has(path);
      out.push({ path, name, dir, depth, open: isOpen, kind: kindOf(path, dir) });
      if (isOpen) walk(path, depth + 1);
    }
  };
  walk("", 0);
  return out;
}
