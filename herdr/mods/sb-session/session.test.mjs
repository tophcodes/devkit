import test from "node:test";
import assert from "node:assert/strict";
import { shownAgent, place, parseSessions, findSession, repos, tildify, summary } from "./session.js";

const space = { id: "s1", folder: "/home/toph/code/devkit", tabs: [{ id: "tab1" }] };
const agents = [
  { address: "t0", space: "s0", pane: "p0" },
  { address: "t2", space: "s1", pane: "p2" },
  { address: "t1", space: "s1", pane: "p1" },
];
const terminals = [{ address: "t1" }, { address: "t2", parent: "t1" }];

// `muster ls --json` as muster prints it.
const sessions = parseSessions(JSON.stringify([
  { bookmark: "other", created: 1, dir: "/home/toph/sessions/other", workspaces: [
    { name: "beloch-other", repo: "/home/toph/code/beloch", path: "/home/toph/sessions/other/beloch-other", backend: "jj", state: "clean" },
  ] },
  { bookmark: "wb-integrate", created: 2, dir: "/home/toph/sessions/wb-integrate", workspaces: [
    { name: "devkit-wb-integrate", repo: "/home/toph/code/devkit", path: "/home/toph/sessions/wb-integrate/devkit-wb-integrate", backend: "jj", state: "dirty" },
    { name: "infra-wb-integrate", repo: "/home/toph/infra", path: "/home/toph/sessions/wb-integrate/infra-wb-integrate", backend: "jj", state: "clean" },
    { name: "gone", repo: "/home/toph/code/gone", path: "/home/toph/sessions/wb-integrate/gone", backend: "jj", state: "missing" },
  ] },
]));

test("the focused agent of the shown space is the session's agent", () => {
  assert.equal(shownAgent(space, agents, { agent: "t2" }, terminals).address, "t2");
});

test("without focus in the space, the agent without a parent terminal is the session's agent", () => {
  assert.equal(shownAgent(space, agents, { agent: "t0" }, terminals).address, "t1");
  assert.equal(shownAgent(space, agents, null, terminals).address, "t1");
});

test("a space without agents has none", () => {
  assert.equal(shownAgent({ id: "s9" }, agents, null, terminals), null);
});

test("a space is where its first pane with a live folder is, else where it was made", () => {
  assert.equal(place(space, [{ tab: "other", cwd: "/x" }, { tab: "tab1", cwd: null }, { tab: "tab1", cwd: "/y" }]), "/y");
  assert.equal(place(space, []), "/home/toph/code/devkit");
});

test("the session is the one whose workspace holds the folder", () => {
  assert.equal(findSession(sessions, "/home/toph/sessions/wb-integrate/devkit-wb-integrate/herdr").bookmark, "wb-integrate");
  assert.equal(findSession(sessions, "/home/toph/sessions/wb-integrate/infra-wb-integrate").bookmark, "wb-integrate");
  // A sibling folder that shares a prefix is outside.
  assert.equal(findSession(sessions, "/home/toph/sessions/other/beloch-other2"), null);
  assert.equal(findSession(sessions, "/home/toph/code/devkit"), null);
  assert.equal(findSession(sessions, null), null);
});

test("muster output that is no list is refused", () => {
  assert.throws(() => parseSessions("{}"));
  assert.deepEqual(parseSessions(""), []);
});

test("the repositories leave out missing workspaces", () => {
  assert.deepEqual(repos(sessions[1]), ["devkit", "infra"]);
  assert.deepEqual(repos(null), []);
});

test("a home folder reads as ~ on any machine", () => {
  assert.equal(tildify("/home/toph/code/devkit"), "~/code/devkit");
  assert.equal(tildify("/Users/toph"), "~");
  assert.equal(tildify("/srv/repos/x"), "/srv/repos/x");
  assert.equal(tildify("/home/tophx"), "~");
});

test("the chip reads name, repositories and folder; outside muster name and folder", () => {
  assert.deepEqual(summary("wb-integrate", sessions[1], "/home/toph/sessions/wb-integrate/devkit-wb-integrate"),
    { name: "wb-integrate", rest: "devkit, infra · ~/sessions/wb-integrate/devkit-wb-integrate" });
  assert.deepEqual(summary("scratch", null, "/home/toph/tmp"), { name: "scratch", rest: "~/tmp" });
});
