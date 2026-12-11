// What the session segment shows. No herdr imports, so it runs under `node` (session.test.mjs).
//
// A session is the shown space, its agent the one agent.js picks. The muster session is the one
// from `muster ls --json` whose workspace folder holds the agent's `herdr.folder`.

/** Where a space is now: the live folder of its first pane that has one, else where it was made. */
export function place(space, panes) {
  const tabs = new Set((space?.tabs ?? []).map((t) => t.id));
  return (panes ?? []).find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space?.folder || null;
}

/** The sessions in `muster ls --json` output. Throws on output that is no JSON list. */
export function parseSessions(stdout) {
  const list = JSON.parse(stdout || "[]");
  if (!Array.isArray(list)) throw new Error("muster ls --json printed no list");
  return list.filter((s) => s && Array.isArray(s.workspaces));
}

/** The session whose workspace folder holds `folder`, or null. */
export function findSession(sessions, folder) {
  if (!folder) return null;
  const inside = (path) => typeof path === "string" && (folder + "/").startsWith(path.replace(/\/+$/, "") + "/");
  return (sessions ?? []).find((s) => s.workspaces.some((w) => inside(w.path))) ?? null;
}

/** A folder's last part. */
export const base = (path) => String(path ?? "").replace(/\/+$/, "").split("/").pop();

/** The names of the repositories the session has workspaces of, without missing ones. */
export function repos(session) {
  const names = (session?.workspaces ?? []).filter((w) => w.state !== "missing").map((w) => base(w.repo));
  return [...new Set(names.filter(Boolean))];
}

/**
 * A path with its home folder as "~". The home is the user folder under /home or /Users, which
 * holds on every machine of the fleet; a path elsewhere stays whole.
 */
export const tildify = (path) => (path ? String(path).replace(/^\/(home|Users)\/[^/]+(?=\/|$)/, "~") : "");

/** The chip's parts: the name, then the repositories and the folder joined by " · ". */
export function summary(name, session, pwd) {
  const rest = [repos(session).join(", "), tildify(pwd)].filter(Boolean).join(" · ");
  return { name: name || "—", rest };
}
