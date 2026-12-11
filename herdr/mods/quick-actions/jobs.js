// Copyright (c) 2026 Douglas Cunha
// Licensed under the MIT License; the full text is in herdr/LICENSES/MIT-quick-actions.txt.
// Modified from the quick-actions mod of herdr-powertools.
//
// Background jobs: an action that runs in a herdr-core terminal with no pane (`hc run --bg`),
// on the project's machine. Every function takes `hc(args) => Promise<{ code, stdout, stderr }>`
// as its first argument, so the same code runs under the app and under `node`.
//
// A job is { action, name, machine, folder, address, status, code, started, ended, stopping }.
// status: "running", then "ok" (exit 0), "failed" (another exit code), "stopped" (the person
// stopped it) or "lost" (herdr-core no longer knows the terminal).

// The label that ties a core terminal to the action it runs.
export const LABEL = "quick-actions";
// The lines of output a finished job keeps.
export const KEEP_LINES = 2000;

/** The `hc` arguments that start an action as a job in the project's folder on its machine. */
export function jobArgs(project, action) {
  const args = ["run", "--bg", "--json", "--no-parent", "--no-notify", "--label", `${LABEL}=${action.id}`];
  if (project.machine) args.push("--on", project.machine);
  // hc needs an absolute folder; without one the job starts in the machine's home.
  if (project.folder) args.push("--cwd", project.folder);
  return [...args, "--", "sh", "-c", action.command];
}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

/** Starts a job and returns it as running. Rejects with herdr-core's message when it does not start. */
export async function startJob(hc, project, action, now = Date.now()) {
  const r = await hc(jobArgs(project, action));
  const reply = parse(r.stdout) ?? parse(r.stderr);
  if (r.code !== 0 || !reply?.address) {
    const e = reply?.error;
    // A folder missing on the machine shows as "cannot start sh"; the hint names the folder too.
    throw new Error(e?.message ? `${e.message}${e.hint ? ` (${e.hint})` : ""}` : (r.stderr || r.stdout || "hc run failed").trim());
  }
  return {
    action: action.id, name: action.name, machine: project.machine ?? null, folder: project.folder,
    address: reply.address, status: "running", code: null, started: now, ended: null, stopping: false,
  };
}

/** A terminal's output, the last KEEP_LINES lines, or "" when it cannot be read. */
export async function readOutput(hc, address) {
  const r = await hc(["read", address, "--lines", String(KEEP_LINES)]).catch(() => null);
  return r?.code === 0 ? r.stdout.replace(/\s+$/, "") : "";
}

/**
 * Looks at a running job once. Resolves with null while it runs or when herdr-core did not
 * answer (the next look asks again), else with the finished job's fields and its output:
 * { status, code, ended, output }. A finished terminal is removed from herdr-core.
 */
export async function probeJob(hc, job, now = Date.now()) {
  const r = await hc(["get", job.address, "--json"]).catch(() => null);
  if (!r) return null;
  const reply = parse(r.stdout) ?? parse(r.stderr);
  const t = reply?.terminal ?? reply;
  const gone = reply?.error?.kind === "not_found" || (t && !reply?.error && t.labels?.[LABEL] !== job.action);
  if (gone) return { status: "lost", code: null, ended: now, output: "" };
  if (r.code !== 0 || !t || reply?.error) return null;
  if (t.state !== "finished") return null;
  const output = await readOutput(hc, job.address);
  await hc(["rm", job.address]).catch(() => null);
  const code = typeof t.exit_code === "number" ? t.exit_code : null;
  const status = job.stopping ? "stopped" : code === 0 ? "ok" : "failed";
  return { status, code, ended: now, output };
}

/** Stops a running job; the next probe reports it as stopped. */
export async function stopJob(hc, job) {
  await hc(["kill", job.address]).catch(() => null);
}

/** A time span for people: "12 s", "3 min", "2 h". */
export function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${Math.round(s / 3600)} h`;
}

/** A job's state in a few words. */
export function stateText(job, now = Date.now()) {
  if (!job) return "";
  if (job.status === "running") return job.stopping ? "Stopping" : `Running for ${span(now - job.started)}`;
  const ago = job.ended ? ` · ${span(now - job.ended)} ago` : "";
  if (job.status === "ok") return `Done in ${span((job.ended ?? now) - job.started)}${ago}`;
  if (job.status === "stopped") return `Stopped${ago}`;
  if (job.status === "lost") return `Lost: herdr-core no longer knows its terminal${ago}`;
  return `Failed${job.code != null ? ` with exit code ${job.code}` : ""}${ago}`;
}
