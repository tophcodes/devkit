import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  FOLDERS_SCRIPT, ROOT_SCRIPT, STORE_SCRIPT, adoptedFolder, applyChange, parseStore, selfName, storeText, toFile, toWindow, basename, completeFolder, countTasks, defaultName, filterIcons, githubUrl, iconNames,
  matchFolders, matchProjects, moveItem, normalize, parseRoot, projectFrom, repoKey, sessionBookmark, splitPath,
  sessionChange, sessionFolders, tildify, workingRepos,
} from "./projects.js";

const terms = [
  { address: "t1", labels: { "herdr.space": "sp1", "herdr.folder": "/r/a", "herdr.folders": "/r/a:/r/b/sub::/tmp/x", "herdr.change": "fix-it" } },
  { address: "t2", labels: { "herdr.space": "sp1", "herdr.folder": "/r/c" } },
  { address: "t3", labels: { "herdr.space": "sp2", "herdr.folder": "/r/z" } },
  { address: "fram/t4", labels: { "herdr.space": "sp1", "herdr.folder": "/srv/other" } },
  { address: "fram/t5", labels: { "herdr.space": "spf", "herdr.folder": "/srv/f", "herdr.change": "remote-change" } },
  { address: "t6", labels: null },
];

test("a session's folders: the space's, then each terminal's folder labels, once each", () => {
  const space = { id: "sp1", machine: null, folder: "/r/a" };
  assert.deepEqual(sessionFolders(space, terms), ["/r/a", "/r/b/sub", "/tmp/x", "/r/c"]);
});

test("a remote space takes only its machine's terminals, by its id without the prefix", () => {
  const space = { id: "fram/spf", machine: "fram", folder: "" };
  assert.deepEqual(sessionFolders(space, terms), ["", "/srv/f"]);
  assert.deepEqual(sessionChange(space, terms), { machine: "fram", change: "remote-change", folder: "/srv/f" });
});

test("a session's change comes from the first terminal labelled with one", () => {
  assert.deepEqual(sessionChange({ id: "sp1", machine: null, folder: "/r" }, terms), { machine: null, change: "fix-it", folder: "/r/a" });
  assert.equal(sessionChange({ id: "sp2", machine: null, folder: "/r" }, terms), null);
  const noFolder = [{ address: "t9", labels: { "herdr.space": "sp9", "herdr.change": "c" } }];
  assert.deepEqual(sessionChange({ id: "sp9", machine: null, folder: "/home/x" }, noFolder), { machine: null, change: "c", folder: "/home/x" });
});

test("tasks count every checkbox, the ticked ones as done", () => {
  const md = "## 1. Setup\n- [x] 1.1 one\n- [ ] 1.2 two\n  - [X] 1.3 nested\n-[x] not a box\n* [x] other bullet\ntext - [x] inline\n";
  assert.deepEqual(countTasks(md), { done: 2, total: 3 });
  assert.deepEqual(countTasks(""), { done: 0, total: 0 });
  assert.deepEqual(countTasks(null), { done: 0, total: 0 });
});

test("a jj workspace resolves to its main repository", () => {
  const out = "/home/me\njj\n/home/me/sessions/b/devkit-b\n../../../../code/devkit/.jj/repo\n";
  assert.deepEqual(parseRoot(out), { home: "/home/me", root: "/home/me/code/devkit", top: "/home/me/sessions/b/devkit-b" });
  assert.deepEqual(parseRoot("/home/me\njj\n/home/me/code/devkit\n"), { home: "/home/me", root: "/home/me/code/devkit", top: "/home/me/code/devkit" });
  assert.deepEqual(parseRoot("/home/me\njj\n/w\n/abs/main/.jj/repo\n"), { home: "/home/me", root: "/abs/main", top: "/w" });
});

test("a git worktree resolves to its main repository, a plain checkout to itself", () => {
  assert.deepEqual(parseRoot("/h\ngit\n/h/wt\ngitdir: /h/code/x/.git/worktrees/wt\n"), { home: "/h", root: "/h/code/x", top: "/h/wt" });
  assert.deepEqual(parseRoot("/h\ngit\n/h/code/x\n"), { home: "/h", root: "/h/code/x", top: "/h/code/x" });
  assert.deepEqual(parseRoot("/h\n"), { home: "/h", root: null, top: null });
  assert.deepEqual(parseRoot(""), { home: "", root: null, top: null });
});

test("normalize folds . and ..", () => {
  assert.equal(normalize("/a/b/../c/./d/"), "/a/c/d");
  assert.equal(normalize("/a/../../b"), "/b");
});

test("the root script finds the main repository of a jj workspace, a repo and nothing", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "wb-side-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "code/devkit/.jj/repo"), { recursive: true });
  mkdirSync(join(dir, "code/devkit/herdr/mods"), { recursive: true });
  mkdirSync(join(dir, "sessions/b/devkit-b/.jj"), { recursive: true });
  mkdirSync(join(dir, "sessions/b/devkit-b/openspec/changes"), { recursive: true });
  writeFileSync(join(dir, "sessions/b/devkit-b/.jj/repo"), "../../../../code/devkit/.jj/repo");
  mkdirSync(join(dir, "plain/sub"), { recursive: true });
  mkdirSync(join(dir, "gitrepo/.git"), { recursive: true });
  const run = (folder) => { const { home, root } = parseRoot(spawnSync("/bin/sh", ["-c", ROOT_SCRIPT, "sh", folder], { encoding: "utf8", env: { ...process.env, HOME: dir } }).stdout); return { home, root }; };
  const main = join(dir, "code/devkit");
  assert.deepEqual(run(join(dir, "sessions/b/devkit-b/openspec/changes")), { home: dir, root: main });
  assert.deepEqual(run("~/code/devkit/herdr/mods"), { home: dir, root: main });
  assert.deepEqual(run(join(dir, "gitrepo")), { home: dir, root: join(dir, "gitrepo") });
  assert.deepEqual(run(join(dir, "plain/sub")), { home: dir, root: null });
  assert.deepEqual(run(join(dir, "missing")), { home: dir, root: null });
  assert.deepEqual(run(""), { home: dir, root: null });
});

test("a project matches a session on the same machine and repository", () => {
  const projects = [
    { id: "a", machine: null, folder: "~/code/devkit" },
    { id: "b", machine: "fram", folder: "/srv/devkit" },
    { id: "c", machine: null, folder: "~/code/unknown" },
  ];
  const roots = { a: "/h/code/devkit", b: "/h/code/devkit", c: undefined };
  const got = matchProjects(projects, [repoKey(null, "/h/code/devkit")], (p) => roots[p.id]);
  assert.deepEqual(got.map((p) => p.id), ["a"]);
  assert.deepEqual(matchProjects(projects, [repoKey("fram", "/h/code/devkit")], (p) => roots[p.id]).map((p) => p.id), ["b"]);
  assert.deepEqual(matchProjects(projects, [], (p) => roots[p.id]), []);
});

test("GitHub links come only from github.com remotes", () => {
  assert.equal(githubUrl("git@github.com:tophcodes/devkit.git\n"), "https://github.com/tophcodes/devkit");
  assert.equal(githubUrl("https://github.com/tophcodes/devkit"), "https://github.com/tophcodes/devkit");
  assert.equal(githubUrl("https://user:tok@github.com/o/r.git"), "https://github.com/o/r");
  assert.equal(githubUrl("ssh://git@github.com/o/r.git"), "https://github.com/o/r");
  assert.equal(githubUrl("git@git.example.org:o/r.git"), null);
  assert.equal(githubUrl("https://github.com.evil.example/o/r"), null);
  assert.equal(githubUrl(""), null);
});

test("paths shorten to ~ under home", () => {
  assert.equal(tildify("/home/me/code/x", "/home/me"), "~/code/x");
  assert.equal(tildify("/home/me", "/home/me"), "~");
  assert.equal(tildify("/home/meow", "/home/me"), "/home/meow");
  assert.equal(tildify("", "/home/me"), "~");
  assert.equal(tildify("/srv/x", ""), "/srv/x");
});

test("a new project is named after its folder and keeps no icon", () => {
  assert.equal(basename("~/code/devkit/"), "devkit");
  assert.equal(basename("~"), "");
  assert.deepEqual(projectFrom({ id: "p1", name: " ", machine: "", folder: " ~/code/devkit ", color: "ansi4" }),
    { id: "p1", name: "devkit", machine: null, folder: "~/code/devkit", color: "ansi4", icon: null });
  assert.equal(projectFrom({ id: "p2", name: "", machine: "fram", folder: "", color: "ansi1" }).name, "home");
  assert.equal(projectFrom({ id: "p3", name: "Infra", machine: "fram", folder: "/srv", color: "ansi1" }).machine, "fram");
});

test("a new project keeps the icon it was given, a blank one as none", () => {
  assert.equal(projectFrom({ id: "p4", name: "x", folder: "", color: "ansi1", icon: "docker" }).icon, "docker");
  assert.equal(projectFrom({ id: "p5", name: "x", folder: "", color: "ansi1", icon: "" }).icon, null);
});

test("a blank name defaults to the folder's last part, else home", () => {
  assert.equal(defaultName(" ~/code/devkit/ "), "devkit");
  assert.equal(defaultName("~"), "home");
  assert.equal(defaultName(""), "home");
});

test("a typed folder splits into the folder to list and the segment to complete", () => {
  assert.deepEqual(splitPath("~/co"), { parent: "~/", segment: "co" });
  assert.deepEqual(splitPath("~/"), { parent: "~/", segment: "" });
  assert.deepEqual(splitPath("/etc/ni"), { parent: "/etc/", segment: "ni" });
  assert.deepEqual(splitPath("/"), { parent: "/", segment: "" });
  assert.deepEqual(splitPath("code"), { parent: "", segment: "code" });
  assert.deepEqual(splitPath(""), { parent: "", segment: "" });
  assert.equal(splitPath("~"), null);
  assert.equal(completeFolder("~/", "code"), "~/code/");
});

test("completions start with the segment, hide dotfolders unless asked, at most eight", () => {
  const out = "zeta\n.\n..\n.config\nalpha\nalpine\nbeta\n";
  assert.deepEqual(matchFolders(out, "al"), ["alpha", "alpine"]);
  assert.deepEqual(matchFolders(out, ""), ["alpha", "alpine", "beta", "zeta"]);
  assert.deepEqual(matchFolders(out, "."), [".config"]);
  const many = Array.from({ length: 12 }, (_, i) => `d${String(i).padStart(2, "0")}`).join("\n");
  assert.equal(matchFolders(many, "d").length, 8);
});

test("the folder listing runs on the machine's own home and lists only folders", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "wb-folders-")));
  try {
    for (const d of ["code", "code/devkit", "code/dotfiles", "cold", ".config", "notes"]) mkdirSync(join(dir, d));
    writeFileSync(join(dir, "code/devnull.txt"), "");
    const run = (parent, segment) => matchFolders(spawnSync("/bin/sh", ["-c", FOLDERS_SCRIPT, "sh", parent, segment],
      { encoding: "utf8", cwd: tmpdir(), env: { ...process.env, HOME: dir } }).stdout, segment);
    assert.deepEqual(run("~/", "co"), ["code", "cold"]);
    assert.deepEqual(run("", "co"), ["code", "cold"]);
    assert.deepEqual(run("~/code/", "dev"), ["devkit"]);
    assert.deepEqual(run("code/", ""), ["devkit", "dotfiles"]);
    assert.deepEqual(run(`${dir}/`, "."), [".config"]);
    assert.deepEqual(run("~/missing/", ""), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("icon names are the svg stems of the folder, filtered by a part of the name", () => {
  const names = iconNames("docker.svg\nLICENSES.md\nnix.svg\nnode.svg\nLICENSE-Lucide.txt\n");
  assert.deepEqual(names, ["docker", "nix", "node"]);
  assert.deepEqual(filterIcons(names, " NO "), ["node"]);
  assert.deepEqual(filterIcons(names, ""), names);
});

test("an item moves to the index it is dropped on", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 1, 1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b"], 0, 5), ["a", "b"]);
});

test("a new session's bookmark is s- and the time in base 36", () => {
  assert.equal(sessionBookmark(1765000000123), `s-${(1765000000).toString(36)}`);
  assert.match(sessionBookmark(Date.now()), /^s-[0-9a-z]+$/);
});

test("muster's session list names the new session's workspace folder", () => {
  const out = JSON.stringify([
    { bookmark: "other", workspaces: [{ path: "/home/me/sessions/other/devkit-other", repo: "/home/me/code/devkit" }] },
    { bookmark: "s-x", workspaces: [{ path: "/home/me/sessions/s-x/devkit-s-x", repo: "/home/me/code/devkit" }] },
  ]);
  assert.equal(adoptedFolder(out, "s-x"), "/home/me/sessions/s-x/devkit-s-x");
  assert.equal(adoptedFolder(out, "s-y"), null);
  assert.equal(adoptedFolder("session s-x at /x\n", "s-x"), null);
});

test("a session's repositories: matched projects first, in the projects' order, then the others; a workspace before the main checkout", () => {
  const projects = [{ id: "devkit", machine: null }, { id: "infra", machine: null }, { id: "far", machine: "fram" }];
  const roots = { devkit: "/h/code/devkit", infra: "/h/infra", far: "/h/x" };
  const resolved = [
    { home: "/h", root: "/h/infra", top: "/h/infra" },
    { home: "/h", root: "/h/code/devkit", top: "/h/code/devkit" },
    { home: "/h", root: "/h/infra", top: "/h/s/u/infra-u" },
    { home: "/h", root: "/h/x", top: "/h/x" },
    undefined,
    { home: "/h", root: "/h/code/devkit", top: "/h/s/w/devkit-w" },
    { home: "/h", root: null, top: null },
  ];
  assert.deepEqual(workingRepos(null, resolved, projects, (p) => roots[p.id], "/h"), [
    { project: "devkit", machine: null, folder: "/h/s/w/devkit-w", root: "/h/code/devkit", label: "~/s/w/devkit-w" },
    { project: "infra", machine: null, folder: "/h/s/u/infra-u", root: "/h/infra", label: "~/s/u/infra-u" },
    { project: null, machine: null, folder: "/h/x", root: "/h/x", label: "~/x" },
  ]);
  assert.deepEqual(workingRepos(null, [{ root: "/h/infra", top: "/h/infra" }], [], () => null, "/h"),
    [{ project: null, machine: null, folder: "/h/infra", root: "/h/infra", label: "~/infra" }]);
  assert.deepEqual(workingRepos(null, [undefined], projects, (p) => roots[p.id], "/h"), []);
});

test("the store script reads, creates and replaces the file only from the content it was read with", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "wb-store-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync("/bin/sh", ["-c", STORE_SCRIPT, "sh", ...args], { encoding: "utf8", env: { ...process.env, HOME: dir } });
  assert.deepEqual(parseStore(run("read").stdout), { found: false });
  const first = storeText([{ id: "a", name: "A", machine: null, folder: "~/a", color: "ansi1", icon: null }]);
  assert.equal(run("write", "absent", "", first).status, 0);
  assert.equal(run("write", "absent", "", first).status, 3);
  const read = parseStore(run("read").stdout);
  assert.equal(read.text, first);
  assert.deepEqual(read.projects.map((p) => p.id), ["a"]);
  const second = storeText([]);
  assert.equal(run("write", "present", "stale", second).status, 3);
  assert.equal(run("write", "present", read.text, second).status, 0);
  assert.deepEqual(parseStore(run("read").stdout).projects, []);
});

test("an unreadable store reports its text and no projects", () => {
  assert.deepEqual(parseStore("present\n{not json"), { found: true, text: "{not json", projects: null });
  assert.deepEqual(parseStore("present\n[]"), { found: true, text: "[]", projects: null });
  assert.deepEqual(parseStore('present\n{"projects":[{"id":"a"},null,{"name":"x"}]}').projects, [{ id: "a", machine: null }]);
});

test("the home names this computer by its name in the home's machines, else by its host name", () => {
  const ls = JSON.stringify({ machines: [
    { name: "hausgold", host: "endurance" }, { name: "endurance", host: "endurance" }, { name: "box", host: "molybdenum" },
  ] });
  assert.equal(selfName(ls, "endurance.lan"), "endurance");
  assert.equal(selfName(ls, "Molybdenum"), "box");
  assert.equal(selfName(ls, "vasa"), "vasa");
  assert.equal(selfName("not json", "vasa.local"), "vasa");
});

test("machines translate between the home's names and this window's", () => {
  const file = [{ id: "h", machine: null }, { id: "f", machine: "fram" }, { id: "me", machine: "molybdenum" }];
  const shown = toWindow(file, "endurance", "molybdenum");
  assert.deepEqual(shown.map((p) => p.machine), ["endurance", "fram", null]);
  assert.deepEqual(toFile(shown, "endurance", "molybdenum"), file);
  assert.deepEqual(toWindow(file, null, null), file);
  assert.deepEqual(toFile(file, null, null), file);
});

test("a change applies to the list as the store holds it now", () => {
  const list = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  assert.deepEqual(applyChange(list, { put: { id: "b", name: "B2" } }).map((p) => p.name), ["A", "B2", "C"]);
  assert.deepEqual(applyChange(list, { put: { id: "d", name: "D" } }).map((p) => p.id), ["a", "b", "c", "d"]);
  assert.deepEqual(applyChange(list, { remove: "b" }).map((p) => p.id), ["a", "c"]);
  assert.deepEqual(applyChange(list, { remove: "x" }), list);
  assert.deepEqual(applyChange(list, { move: "a", to: "c" }).map((p) => p.id), ["b", "c", "a"]);
  assert.deepEqual(applyChange(list, { move: "a", to: "gone" }), list);
  assert.deepEqual(applyChange(list, null), list);
});
