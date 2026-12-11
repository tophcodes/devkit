// Which child of the stack `center` a space shows. Pure, so node tests can load it.

/** The stack beside the sidebar and its child per view. */
export const STACK = "center";
export const CHILD = { agent: "cockpit", board: "board" };

/** The shared state key for the per-space override: `{ [spaceId]: "agent" | "board" }`. */
export const OVERRIDE = "board.override";

/** The view a space opens on: its override, else Board when its folder holds `openspec/`.
 *  `hasSpec` is undefined while the check runs; the result is then null (nothing to apply). */
export function wantedView(override, spaceId, hasSpec) {
  const set = override?.[spaceId];
  if (set === "agent" || set === "board") return set;
  if (hasSpec === undefined) return null;
  return hasSpec ? "board" : "agent";
}

/** The shown child of the stack with id `id` in a layout tree, or null when the tree has no such
 *  stack. A stack without `active` shows its first child. */
export function stackActive(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id && node.type === "stack") return node.active ?? node.children?.[0]?.id ?? null;
  for (const c of node.children ?? []) {
    const found = stackActive(c, id);
    if (found) return found;
  }
  return null;
}

/** The view a stack child stands for, or null. */
export const viewOf = (child) => Object.keys(CHILD).find((v) => CHILD[v] === child) ?? null;
