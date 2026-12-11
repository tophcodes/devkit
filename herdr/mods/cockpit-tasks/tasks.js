// What the cockpit's tasks block shows, read from an agent's labels and its change's tasks.md.
// Pure, so node tests can load it.

/** The machine of a terminal address ("fram/t13" -> "fram"), null for this computer. */
export function machineOf(address) {
  const parts = String(address ?? "").split("/");
  return parts.length === 2 && parts[0] ? parts[0] : null;
}

/** The change an agent works on and the task ids it claimed, from its terminal labels:
 *  `herdr.change`, else the change named in `herdr.tasks` (`<change>:<id>,<id>`). Claimed ids
 *  count only for that change. Null without either label. */
export function agentChange(labels) {
  const tasks = labels?.["herdr.tasks"] ?? "";
  const cut = tasks.indexOf(":");
  const claimedChange = cut > 0 ? tasks.slice(0, cut) : null;
  const change = labels?.["herdr.change"] || claimedChange;
  if (!change) return null;
  const claimed = claimedChange === change ? tasks.slice(cut + 1).split(",").filter(Boolean) : [];
  return { change, claimed };
}

/** The checkbox lines of a tasks.md, each with the `## ` section above it:
 *  `- [ ] 1.2 Text` -> `{ id: "1.2", text: "Text", done: false, section }`. A line without a
 *  numeric id keeps the whole text and `id: null`. */
export function parseTasks(markdown) {
  const out = [];
  let section = null;
  for (const line of String(markdown ?? "").split("\n")) {
    const head = /^##\s+(.*\S)\s*$/.exec(line);
    if (head) {
      section = head[1];
      continue;
    }
    const box = /^\s*- \[([ xX])\]\s+(.*\S)\s*$/.exec(line);
    if (!box) continue;
    const id = /^([0-9][0-9.]*[0-9]|[0-9])\s+(.*)$/.exec(box[2]);
    out.push({ id: id ? id[1] : null, text: id ? id[2] : box[2], done: box[1] !== " ", section });
  }
  return out;
}
