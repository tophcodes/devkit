// Copyright (c) 2026 Douglas Cunha
// Licensed under the MIT License; the full text is in herdr/LICENSES/MIT-quick-actions.txt.
// Modified from the quick-actions mod of herdr-powertools.
//
// Where the mod keeps things, all in the herdr-app home of the window's machine:
//   data/quick-actions/actions.json      the actions per project (actions.js); people may edit it
//                                        by hand, every copy reads it again when the rev changes.
//   data/quick-actions/output/<id>.txt   the output of an action's last finished job.
//   shared "quick-actions.rev"           changes when a copy saves the actions.
//   shared "quick-actions.jobs"          { <action id>: job }: the last job of each action (jobs.js).

import { appHome, readTextFile, writeTextFile, shared, setShared } from "herdr";
import * as fs from "fs/promises";
import { normalizeData } from "./actions.js";

export const MOD = "quick-actions";
export const KEY = { rev: "quick-actions.rev", jobs: "quick-actions.jobs" };

const dir = () => `${appHome().replace(/\\/g, "/").replace(/\/+$/, "")}/data/quick-actions`;
const dataPath = () => `${dir()}/actions.json`;
const outputPath = (id) => `${dir()}/output/${id.replace(/[^a-z0-9-]/gi, "-")}.txt`;

/** The data file: { data, text }, or { data: null, error } when it does not parse. */
export async function load() {
  const text = await readTextFile(dataPath());
  if (text == null) return { data: normalizeData(null), text: null };
  try {
    return { data: normalizeData(JSON.parse(text)), text };
  } catch (e) {
    return { data: null, text, error: `${dataPath()}: ${e?.message ?? e}` };
  }
}

/**
 * Changes the data with `change(data) => data` on the newest file and saves it. The write only
 * lands on the text it read, so a copy that saved in between makes this one read and try again.
 */
export async function update(change) {
  await fs.mkdir(dir(), { recursive: true });
  for (let i = 0; ; i++) {
    const cur = await load();
    if (!cur.data) throw new Error(cur.error);
    const next = change(cur.data);
    try {
      await writeTextFile(dataPath(), `${JSON.stringify(next, null, 2)}\n`, cur.text);
      setShared(KEY.rev, Date.now());
      return next;
    } catch (e) {
      if (i === 2) throw e;
    }
  }
}

/** Every action's last job: { <action id>: job }. */
export function jobs() {
  const v = shared(KEY.jobs);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

/** Changes the fields of an action's job; null removes it. */
export function putJob(id, patch) {
  const all = { ...jobs() };
  if (patch === null) delete all[id];
  else all[id] = { ...(all[id] ?? {}), ...patch };
  setShared(KEY.jobs, all);
}

export async function saveOutput(id, text) {
  await fs.mkdir(`${dir()}/output`, { recursive: true });
  await fs.writeFile(outputPath(id), text ? `${text}\n` : "");
}

export const savedOutput = async (id) => (await readTextFile(outputPath(id)).catch(() => null)) ?? "";

export const dropOutput = (id) => fs.unlink(outputPath(id)).catch(() => null);
