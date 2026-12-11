import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { board, command, isFolded, labelledAgents, parse, spaceFolder } from "./board.js";

const fixture = (name) => {
  const read = (kind) => readFileSync(new URL(`./fixtures/${name}.${kind}.json`, import.meta.url), "utf8");
  return `${read("list")}\x1e${read("status")}`;
};
const names = (cards) => cards.map((c) => c.name);

test("the command joins both outputs with a record separator", (t) => {
  // A stand-in CLI that answers with the subcommand and its arguments.
  const bin = mkdtempSync(join(tmpdir(), "change-board-"));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, "openspec"), '#!/bin/sh\nprintf \'"%s"\\n\' "$*"\n', { mode: 0o755 });
  const run = (path) => spawnSync("/bin/sh", command.args, { encoding: "utf8", env: { ...process.env, PATH: path } });
  assert.equal(command.cmd, "sh");
  assert.equal(run(bin).stdout, '"list --all --json"\n\x1e"status --all --json"\n');

  // Without the CLI both outputs are empty and only the separator is left.
  const missing = run(join(bin, "empty"));
  assert.equal(missing.stdout, "\x1e");
  assert.throws(() => parse(missing.stdout, missing.stderr), /openspec list gave no JSON/);
});

test("every change of a repository lands once, each in one column", () => {
  const { root, changes } = parse(fixture("infra"));
  assert.equal(root, "/home/user/infra");
  const b = board(changes, []);
  assert.deepEqual(names(b.archived), ["2026-12-11-retire-nomad", "2026-12-09-box-local-door"]);
  assert.deepEqual(names(b.proposed), ["escape-probes", "windmill-workspace-split"]);
  assert.deepEqual(names(b.progress), ["drop-ha-config-mirror"]);
  assert.deepEqual(b.idea, []);
  const all = Object.values(b).flat().map((c) => c.name).sort();
  assert.deepEqual(all, changes.map((c) => c.name).sort());
});

test("a change with tasks done is in progress, one with none is proposed", () => {
  const b = board(parse(fixture("devkit")).changes, []);
  const card = b.progress.find((c) => c.name === "workbench-cockpit-board");
  assert.deepEqual([card.completed, card.total, card.ready], [14, 24, false]);
  assert.deepEqual(names(b.proposed), ["quick-actions"]);
});

test("a change with every task done carries the ready mark", () => {
  const b = board(parse(fixture("infra")).changes, []);
  assert.equal(b.progress[0].ready, true);
  assert.ok([...b.archived, ...b.proposed].every((c) => !c.ready));
});

test("an idea stays an idea and moves to proposed once promoted", () => {
  assert.deepEqual(names(board(parse(fixture("idea")).changes, []).idea), ["board-idea"]);
  const promoted = board(parse(fixture("promoted")).changes, []);
  assert.deepEqual(promoted.idea, []);
  assert.ok(names(promoted.proposed).includes("board-idea"));
});

test("an agent on a change moves it to progress and shows on its card", () => {
  const agents = labelledAgents(
    [
      { address: "t1", status: "working" },
      { address: "fram/t2", status: "idle" },
      { address: "t3", status: "idle" },
    ],
    [
      { address: "t1", labels: { "herdr.change": "escape-probes" } },
      { address: "fram/t2", labels: { "herdr.change": "escape-probes" } },
      { address: "t3", labels: { "herdr.change": "" } },
    ],
  );
  const b = board(parse(fixture("infra")).changes, agents);
  const card = b.progress.find((c) => c.name === "escape-probes");
  assert.deepEqual(card.agents.map((a) => a.address), ["t1", "fram/t2"]);
  assert.equal(card.ready, false);
  assert.ok(Object.values(b).flat().filter((c) => c !== card).every((c) => c.agents.length === 0));
});

test("an idea keeps its column while an agent works on it", () => {
  const agents = [{ address: "t1", change: "board-idea" }];
  const b = board(parse(fixture("idea")).changes, agents);
  assert.deepEqual(b.idea[0].agents, agents);
});

test("outside an OpenSpec repository the board is empty", () => {
  assert.deepEqual(parse(fixture("none")), { root: null, changes: [] });
});

test("a status output that is no JSON is an error", () => {
  const list = readFileSync(new URL("./fixtures/infra.list.json", import.meta.url), "utf8");
  assert.throws(() => parse(`${list}\x1e`, "boom"), /openspec status gave no JSON: boom/);
});

test("the space's folder is its first terminal's", () => {
  const space = { folder: "/made", tabs: [{ id: "a" }, { id: "b" }] };
  const panes = [
    { tab: "b", terminal: "t2", cwd: "/second" },
    { tab: "a", terminal: null, cwd: null, mod: "x" },
    { tab: "a", terminal: "t1", cwd: "/first" },
  ];
  assert.equal(spaceFolder(space, panes), "/first");
  assert.equal(spaceFolder(space, []), "/made");
  assert.equal(spaceFolder({ folder: "", tabs: [] }, []), null);
});

test("archived starts folded, the others open, and a stored choice wins", () => {
  assert.deepEqual(["idea", "proposed", "progress", "archived"].map((id) => isFolded(null, id)), [false, false, false, true]);
  const state = { archived: false, idea: true };
  assert.equal(isFolded(state, "archived"), false);
  assert.equal(isFolded(state, "idea"), true);
  assert.equal(isFolded(state, "proposed"), false);
});
