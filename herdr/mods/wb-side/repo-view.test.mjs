import test from "node:test";
import assert from "node:assert/strict";
import { entryKey, focusFolder, sessionRepos, shownRepo, shownRepoOf, within } from "./repo-view.js";

const infra = { project: "infra", machine: null, folder: "/h/sessions/u/infra-u", root: "/h/infra" };
const devkit = { project: "devkit", machine: null, folder: "/h/sessions/w/devkit-w", root: "/h/code/devkit" };
const loose = { project: null, machine: null, folder: "/h/code/x", root: "/h/code/x", label: "~/code/x" };

test("an entry's key names its project, else its folder", () => {
  assert.equal(entryKey(infra), "project:infra");
  assert.equal(entryKey(loose), "folder:/h/code/x");
});

test("within matches the folder itself and what lies below it, not a sibling prefix", () => {
  assert.ok(within("/h/infra", "/h/infra"));
  assert.ok(within("/h/infra/sub", "/h/infra/"));
  assert.ok(!within("/h/infra-u", "/h/infra"));
  assert.ok(!within(null, "/h/infra"));
});

test("a space's published entries, those without a folder left out", () => {
  assert.deepEqual(sessionRepos({ sp: [infra, { project: "y" }, null] }, "sp"), [infra]);
  assert.deepEqual(sessionRepos(null, "sp"), []);
  assert.deepEqual(sessionRepos({ sp: "x" }, "sp"), []);
});

test("the focus folder is the terminal's label, else the pane's live folder", () => {
  const terms = [{ address: "t1", labels: { "herdr.folder": "/h/code/devkit" } }, { address: "t2", labels: {} }];
  const panes = [{ pane: "p2", cwd: "/h/infra" }];
  assert.equal(focusFolder({ terminal: "t1", pane: "p1" }, terms, panes), "/h/code/devkit");
  assert.equal(focusFolder({ terminal: "t2", pane: "p2" }, terms, panes), "/h/infra");
  assert.equal(focusFolder({ terminal: null, pane: null, cwd: "/tmp" }, terms, panes), "/tmp");
  assert.equal(focusFolder(null, terms, panes), null);
});

test("the shown entry: the pick, else the focus's checkout, else its main repository, else the first", () => {
  const all = [infra, devkit, loose];
  assert.equal(shownRepo(all, "project:devkit", "/h/infra"), devkit);
  assert.equal(shownRepo(all, "project:gone", "/h/sessions/w/devkit-w/herdr"), devkit);
  assert.equal(shownRepo(all, null, "/h/code/devkit"), devkit);
  assert.equal(shownRepo(all, null, "/elsewhere"), infra);
  assert.equal(shownRepo([], "project:infra", "/h/infra"), null);
});

test("shownRepoOf reads the space's entries and pick", () => {
  const published = { sp: [infra, devkit] };
  const base = { published, focused: null, terminals: [], panes: [] };
  assert.equal(shownRepoOf({ ...base, space: { id: "sp" }, picks: { sp: "project:devkit" } }), devkit);
  assert.equal(shownRepoOf({ ...base, space: { id: "sp" }, picks: null }), infra);
  assert.equal(shownRepoOf({ ...base, space: { id: "other" }, picks: null }), null);
  assert.equal(shownRepoOf({ ...base, space: null, picks: null }), null);
});
