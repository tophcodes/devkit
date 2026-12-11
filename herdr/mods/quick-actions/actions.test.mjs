import test from "node:test";
import assert from "node:assert/strict";
import { actionsOf, normalizeData, problems, projectOf, shortFolder, tabArgs, withAction, withoutAction } from "./actions.js";
import { jobArgs, probeJob, startJob, stateText } from "./jobs.js";

const INFRA = { machine: null, folder: "/home/toph/infra" };
const DEVKIT = { machine: null, folder: "/home/toph/code/devkit" };
const FRAM = { machine: "fram", folder: "/home/toph/infra" };
const check = { id: "qcheck", name: "just check", command: "just check", target: "job" };

test("a space's project is its machine and its folder without a trailing slash", () => {
  assert.deepEqual(projectOf({ machine: "fram", folder: "/home/toph/infra/" }), FRAM);
  assert.deepEqual(projectOf({ machine: null, folder: "" }), { machine: null, folder: "" });
  assert.deepEqual(projectOf({ machine: null, folder: "/" }), { machine: null, folder: "/" });
});

test("each project lists only its own actions", () => {
  let data = normalizeData(null);
  data = withAction(data, INFRA, check);
  data = withAction(data, DEVKIT, { id: "qfmt", name: "fmt", command: "just fmt" });
  assert.deepEqual(actionsOf(data, INFRA).map((a) => a.name), ["just check"]);
  assert.deepEqual(actionsOf(data, DEVKIT).map((a) => a.name), ["fmt"]);
  // The same folder on another machine is another project.
  assert.deepEqual(actionsOf(data, FRAM), []);
});

test("adding, changing and removing an action", () => {
  let data = withAction(normalizeData(null), FRAM, { id: "qdeploy", name: "deploy fram", command: "just deploy fram", target: "tab" });
  assert.equal(actionsOf(data, FRAM)[0].name, "deploy fram");
  data = withAction(data, FRAM, { id: "qdeploy", name: "deploy fram", command: "just deploy fram boot", target: "job" });
  assert.deepEqual(actionsOf(data, FRAM), [{ id: "qdeploy", name: "deploy fram", command: "just deploy fram boot", target: "job" }]);
  data = withoutAction(data, FRAM, "qdeploy");
  assert.deepEqual(data, { projects: [] });
});

test("the data file survives a round trip and odd input", () => {
  const data = withAction(normalizeData(null), FRAM, check);
  assert.deepEqual(normalizeData(JSON.parse(JSON.stringify(data))), data);
  const odd = normalizeData({ projects: [null, { folder: "/x/", actions: [{ name: " a ", command: "ls\n", target: "nope" }] }] });
  assert.equal(odd.projects.length, 1);
  assert.equal(odd.projects[0].machine, null);
  assert.equal(odd.projects[0].folder, "/x");
  assert.deepEqual({ ...odd.projects[0].actions[0], id: "" }, { id: "", name: "a", command: "ls", target: "tab" });
});

test("a draft needs a name and a command", () => {
  assert.deepEqual(problems({ name: " ", command: "" }), { name: "Give the action a name.", command: "Write the command." });
  assert.deepEqual(problems({ name: "x", command: "ls" }), {});
});

test("a tab runs the command in sh, then the person's shell, in the folder", () => {
  assert.deepEqual(tabArgs("fram/s1", FRAM, check), {
    space: "fram/s1", name: "just check", folder: "/home/toph/infra",
    argv: ["sh", "-c", 'eval "$1"; exec "${SHELL:-sh}"', "quick-action", "just check"],
  });
  assert.equal(tabArgs("s1", { machine: null, folder: "" }, check).folder, undefined);
});

test("a job runs on the project's machine in its folder", () => {
  assert.deepEqual(jobArgs(FRAM, check), [
    "run", "--bg", "--json", "--no-parent", "--no-notify", "--label", "quick-actions=qcheck",
    "--on", "fram", "--cwd", "/home/toph/infra", "--", "sh", "-c", "just check",
  ]);
  assert.deepEqual(jobArgs({ machine: null, folder: "" }, check).slice(7, 9), ["--", "sh"]);
});

test("shortFolder shows the home folder as ~", () => {
  assert.equal(shortFolder("/home/toph/infra", "/home/toph"), "~/infra");
  assert.equal(shortFolder("", "/home/toph"), "~");
  assert.equal(shortFolder("/srv", "/home/toph"), "/srv");
});

// A fake herdr-core: `terminal` is what `hc get` answers, `screen` what `hc read` answers.
function fakeHc(terminal, screen = "") {
  const calls = [];
  const hc = async (args) => {
    calls.push(args);
    if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "fram/t9", state: "live" }), stderr: "" };
    if (args[0] === "get") return terminal ? { code: 0, stdout: JSON.stringify(terminal), stderr: "" } : { code: 1, stdout: JSON.stringify({ error: { kind: "not_found", message: "gone" } }), stderr: "" };
    if (args[0] === "read") return { code: 0, stdout: `${screen}\n\n`, stderr: "" };
    return { code: 0, stdout: "{}", stderr: "" };
  };
  return { hc, calls };
}

test("a job that exits non-zero is failed, keeps its output and leaves herdr-core", async () => {
  const { hc, calls } = fakeHc({ address: "fram/t9", state: "finished", exit_code: 3, labels: { "quick-actions": "qcheck" } }, "boom");
  const job = await startJob(hc, FRAM, check, 1000);
  assert.equal(job.address, "fram/t9");
  assert.equal(job.status, "running");
  const end = await probeJob(hc, job, 5000);
  assert.deepEqual(end, { status: "failed", code: 3, ended: 5000, output: "boom" });
  assert.deepEqual(calls.at(-1), ["rm", "fram/t9"]);
  assert.equal(stateText({ ...job, ...end }, 5000), "Failed with exit code 3 · 0 s ago");
});

test("a running job reports nothing, a vanished one is lost, a stopped one is stopped", async () => {
  const job = { action: "qcheck", address: "fram/t9", status: "running", started: 0 };
  assert.equal(await probeJob(fakeHc({ state: "live", labels: { "quick-actions": "qcheck" } }).hc, job), null);
  assert.equal((await probeJob(fakeHc(null).hc, job)).status, "lost");
  // A terminal with that address that runs something else is not this job.
  assert.equal((await probeJob(fakeHc({ state: "live", labels: {} }).hc, job)).status, "lost");
  const stopped = await probeJob(fakeHc({ state: "finished", exit_code: 143, labels: { "quick-actions": "qcheck" } }).hc, { ...job, stopping: true });
  assert.equal(stopped.status, "stopped");
});

test("a job that does not start rejects with herdr-core's message", async () => {
  const hc = async () => ({ code: 1, stdout: JSON.stringify({ error: { kind: "spawn_failed", message: "cannot start" } }), stderr: "" });
  await assert.rejects(startJob(hc, FRAM, check), /cannot start/);
});
