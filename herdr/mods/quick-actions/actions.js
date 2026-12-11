// Copyright (c) 2026 Douglas Cunha
// Licensed under the MIT License; the full text is in herdr/LICENSES/MIT-quick-actions.txt.
// Modified from the quick-actions mod of herdr-powertools.
//
// The saved actions, as data. Nothing here touches the app, so it runs under `node`
// (actions.test.mjs).
//
// The data file holds one entry per project, a project being a folder on a machine:
//   { "projects": [ { "machine": "fram" | null, "folder": "/home/toph/infra",
//                     "actions": [ { "id", "name", "command", "target": "tab" | "job" } ] } ] }
// `machine` null is the machine the window runs on; `folder` "" is that machine's home.

export const TARGETS = ["tab", "job"];

export const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const str = (v) => (typeof v === "string" ? v : "");

/** The project of a space: its machine and its folder, without a trailing slash. */
export function projectOf(space) {
  const folder = str(space?.folder).trim();
  return { machine: space?.machine ?? null, folder: folder === "/" ? folder : folder.replace(/\/+$/, "") };
}

export const sameProject = (a, b) => (a?.machine ?? null) === (b?.machine ?? null) && str(a?.folder) === str(b?.folder);

/** An action with every field; an unknown target becomes "tab". */
export function normalizeAction(a) {
  return {
    id: typeof a?.id === "string" && /^[a-z0-9-]{1,24}$/.test(a.id) ? a.id : newId(),
    name: str(a?.name).trim(),
    command: str(a?.command).replace(/\s+$/, ""),
    target: TARGETS.includes(a?.target) ? a.target : "tab",
  };
}

/** The data file's content with every field, from parsed JSON of any shape. */
export function normalizeData(json) {
  const projects = Array.isArray(json?.projects) ? json.projects : [];
  return {
    projects: projects
      .filter((p) => p && typeof p === "object")
      .map((p) => ({
        machine: typeof p.machine === "string" && p.machine ? p.machine : null,
        folder: projectOf(p).folder,
        actions: (Array.isArray(p.actions) ? p.actions : []).map(normalizeAction),
      })),
  };
}

/** The actions of one project. */
export const actionsOf = (data, project) => data.projects.find((p) => sameProject(p, project))?.actions ?? [];

/** The data with `action` added to the project, or put in place of the action with its id. */
export function withAction(data, project, action) {
  const a = normalizeAction(action);
  const has = data.projects.some((p) => sameProject(p, project));
  const projects = has ? data.projects : [...data.projects, { ...projectOf(project), actions: [] }];
  return {
    projects: projects.map((p) => {
      if (!sameProject(p, project)) return p;
      const i = p.actions.findIndex((x) => x.id === a.id);
      return { ...p, actions: i < 0 ? [...p.actions, a] : p.actions.map((x, j) => (j === i ? a : x)) };
    }),
  };
}

/** The data without the action `id` of the project; a project left empty goes too. */
export function withoutAction(data, project, id) {
  return {
    projects: data.projects
      .map((p) => (sameProject(p, project) ? { ...p, actions: p.actions.filter((x) => x.id !== id) } : p))
      .filter((p) => p.actions.length > 0),
  };
}

/** What keeps a draft from being saved: { name?, command? }. */
export function problems(draft) {
  const e = {};
  if (!str(draft?.name).trim()) e.name = "Give the action a name.";
  if (!str(draft?.command).trim()) e.command = "Write the command.";
  return e;
}

/**
 * The arguments of `tab.new` that run an action in a new tab of the space. The command runs in
 * `sh`, then the person's shell takes over the tab, so the output stays readable and the tab
 * stays usable in the project's folder.
 */
export function tabArgs(spaceId, project, action) {
  const args = { space: spaceId, name: action.name, argv: ["sh", "-c", 'eval "$1"; exec "${SHELL:-sh}"', "quick-action", action.command] };
  if (project.folder) args.folder = project.folder;
  return args;
}

/** A short path for people: the home folder as "~". */
export function shortFolder(folder, home) {
  if (!folder) return "~";
  if (home && folder === home) return "~";
  if (home && folder.startsWith(`${home}/`)) return `~${folder.slice(home.length)}`;
  return folder;
}
