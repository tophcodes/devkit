import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CLOSE_KEYS, LABEL, OPEN_KEYS, TAB, anchorPane, buffersPath, closeArgs, closeKeysArgs, diffPath, handoffArgs, handoffPath,
  helixOf, helixTab, localId, machineOfAddress, openKeysArgs, startArgv, tabNewArgs, writeDiffCommand,
} from "./helix.js";
import { command } from "./patch.js";

test("ids and addresses lose their machine prefix", () => {
  assert.equal(localId("fram/s3"), "s3");
  assert.equal(localId("s3"), "s3");
  assert.equal(machineOfAddress("fram/t13"), "fram");
  assert.equal(machineOfAddress("t13"), null);
});

test("the handoff file is per space and safe as a file name", () => {
  assert.equal(handoffPath("fram/s3"), "/tmp/herdr-wb-helix-s3");
  assert.equal(handoffPath("a b.c"), "/tmp/herdr-wb-helix-a_b_c");
});

test("a running hx opens its handoff file on esc, alt-f12, pressed through hc on its machine", () => {
  assert.deepEqual(OPEN_KEYS, ["esc", "alt+f12"]);
  assert.deepEqual(openKeysArgs("fram/t7"), ["keys", "t7", "esc", "alt+f12"]);
});

// Runs `argv` with stand-ins for hc and hx on PATH; returns what each was called with.
function runStart(argv) {
  const dir = mkdtempSync(join(tmpdir(), "wb-helix-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "hc"), `#!/bin/sh\nprintf '%s\\n' "$@" >> "${dir}/hc"\n`);
  // hx also records its pid and its process group.
  writeFileSync(join(bin, "hx"), `#!/bin/sh\n{ pwd; printf '%s\\n' "$HERDR_OPEN" "$@"; echo $$; cut -d' ' -f5 /proc/$$/stat; } > "${dir}/hx"\n`);
  chmodSync(join(bin, "hc"), 0o755);
  chmodSync(join(bin, "hx"), 0o755);
  try {
    execFileSync(argv[0], argv.slice(1), { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HC_TERMINAL_ID: "t9" } });
    return { dir, hc: readFileSync(join(dir, "hc"), "utf8").split("\n"), hx: readFileSync(join(dir, "hx"), "utf8").split("\n") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a new hx labels its terminal, starts in the folder with the file and HERDR_OPEN, and ends the terminal when it exits", () => {
  const folder = mkdtempSync(join(tmpdir(), "wb-repo "));
  try {
    const r = runStart(startArgv("fram/s3", folder, `${folder}/a b.md`));
    assert.deepEqual(r.hc.slice(0, 5), ["label", "t9", `${LABEL}=s3`, "kill", "t9"]);
    assert.deepEqual(r.hx.slice(0, 3), [folder, "/tmp/herdr-wb-helix-s3", `${folder}/a b.md`]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

// herdr runs the argv under `fish -c`, which keeps it in fish's process group: without a group
// of its own, hx never becomes the terminal's foreground program.
test("a new hx leads its own process group", () => {
  const folder = mkdtempSync(join(tmpdir(), "wb-repo "));
  try {
    const r = runStart(startArgv("s3", folder, `${folder}/a.md`));
    assert.equal(r.hx[3], r.hx[4]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("the handoff write puts the path, spaces kept, into the space's file", () => {
  const args = handoffArgs("s3", "/x/a b.md");
  assert.equal(args[3], "/tmp/herdr-wb-helix-s3");
  const dir = mkdtempSync(join(tmpdir(), "wb-helix-"));
  try {
    execFileSync("sh", [...args.slice(0, 3), join(dir, "handoff"), ...args.slice(4)]);
    assert.equal(readFileSync(join(dir, "handoff"), "utf8"), "/x/a b.md");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const term = (address, labels, fg = "hx", state = "live", created_ms = 0) => ({ address, labels, state, created_ms, foreground: fg ? { argv: [fg] } : null });

test("helixOf finds the space's live hx on the space's machine", () => {
  const terms = [
    term("t1", { [LABEL]: "s3" }, "fish"),
    term("fram/t2", { [LABEL]: "s4" }),
    term("t3", { [LABEL]: "s3" }, "hx", "exited"),
    term("fram/t4", { [LABEL]: "s3" }, "/nix/store/x-helix/bin/.hx-wrapped"),
    term("t5", { [LABEL]: "s3" }, null),
  ];
  assert.equal(helixOf(terms, "fram/s3", "fram").address, "fram/t4");
  assert.equal(helixOf(terms, "s3", null).address, "t5");
  assert.equal(helixOf(terms.slice(0, 3), "s3", null), null);
  assert.equal(helixOf(terms, "s9", null), null);
});

test("anchorPane prefers the agent of the shown tab", () => {
  const space = { id: "s1", tabs: [{ id: "a", active: false }, { id: "b", active: true }] };
  const agents = [{ address: "t1", space: "s1", tab: "a" }, { address: "t2", space: "s1", tab: "b" }, { address: "t9", space: "s2", tab: "c" }];
  const panes = [{ pane: "p1", terminal: "t1", tab: "a" }, { pane: "p2", terminal: "t2", tab: "b" }, { pane: "p3", terminal: "t3", tab: "b" }];
  assert.equal(anchorPane(space, agents, panes).pane, "p2");
  assert.equal(anchorPane(space, agents.slice(0, 1), panes).pane, "p1");
  assert.equal(anchorPane(space, [], panes).pane, "p2");
  assert.equal(anchorPane(space, [], []), null);
  assert.equal(anchorPane(null, agents, panes), null);
});

test("a diff for hx goes to a fresh folder per request and replaces the earlier ones", () => {
  assert.equal(diffPath("s3", "src/a b.rs", 7), "/tmp/herdr-wb-helix-s3.diffs/7/src/a b.rs.diff");
  const fake = { cmd: "printf", args: ["diff --git a/x b/x\\n"] };
  const dir = mkdtempSync(join(tmpdir(), "wb-helix-"));
  // The same command with the folder moved from /tmp into a test folder.
  const run = (stamp) => {
    const c = writeDiffCommand("s3", "src/a b.rs", stamp, fake);
    const moved = c.args.map((a) => a.replace(`${handoffPath("s3")}.diffs`, join(dir, "diffs")));
    execFileSync(c.cmd, moved);
    return moved[4];
  };
  try {
    const first = run(1), second = run(2);
    assert.equal(readFileSync(second, "utf8"), "diff --git a/x b/x\n");
    assert.throws(() => readFileSync(first));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the diff written for hx is diff-view's command for that one file", () => {
  const c = writeDiffCommand("s1", "a.md", 1, command({ root: "/r", from: "abc", path: "a.md" }));
  assert.deepEqual(c.args.slice(5), ["sh", "-c", c.args[7], "diff-view", "/r", "abc", "", "a.md", 'root-file:"a.md"']);
});

test("the helix tab has its own handoff folder, buffers file and label", () => {
  assert.equal(handoffPath("fram/s3", TAB), "/tmp/herdr-wb-helix-tab-s3/open");
  assert.equal(buffersPath("fram/s3"), "/tmp/herdr-wb-helix-tab-s3/open.buffers");
  const args = tabNewArgs("fram/s3", "/r", "/r/a.md");
  assert.deepEqual({ ...args, argv: undefined }, { space: "fram/s3", name: "helix", folder: "/r", argv: undefined });
  assert.deepEqual(args.argv.slice(0, 2), ["env", "HERDR_OPEN=/tmp/herdr-wb-helix-tab-s3/open"]);
  assert.deepEqual(args.argv.slice(-3), ["wb.helix-tab=s3", "/r", "/r/a.md"]);
});

test("a running hx closes the buffer named in its close file on esc, alt-f8", () => {
  assert.deepEqual(CLOSE_KEYS, ["esc", "alt+f8"]);
  assert.deepEqual(closeKeysArgs("fram/t7"), ["keys", "t7", "esc", "alt+f8"]);
  const dir = mkdtempSync(join(tmpdir(), "wb-helix-"));
  try {
    // The handoff folder does not exist yet: the write makes it.
    const args = closeArgs("s3", "/x/a b.md");
    assert.equal(args[3], "/tmp/herdr-wb-helix-tab-s3/open.close");
    execFileSync("sh", [...args.slice(0, 3), join(dir, "tab", "open.close"), ...args.slice(4)]);
    assert.equal(readFileSync(join(dir, "tab", "open.close"), "utf8"), "/x/a b.md");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("helixTab finds the tab of the space's labelled terminal, and whether hx still runs there", () => {
  const terms = [
    { ...term("fram/t2", { [TAB.label]: "s3", "herdr.tab": "b" }, "fish"), cwd: "/r" },
    { ...term("t3", { [TAB.label]: "s3" }), cwd: "/q" },
    term("t4", { [LABEL]: "s3" }),
  ];
  // Only the shown tab's panes may be listed: the label names the tab without them.
  const panes = [{ terminal: "t3", tab: "c" }, { terminal: "t4", tab: "d" }];
  assert.deepEqual(helixTab(terms, panes, "fram/s3", "fram"), { address: "fram/t2", tab: "fram/b", folder: "/r", running: false });
  assert.deepEqual(helixTab(terms, panes, "s3", null), { address: "t3", tab: "c", folder: "/q", running: true });
  assert.equal(helixTab(terms, panes, "s4", null), null);
  assert.equal(helixTab(terms, [], "s3", null), null);
  assert.equal(helixTab(terms, [], "fram/s3", "fram").tab, "fram/b");
  // The pane's hx and the tab's are told apart by their labels.
  assert.equal(helixOf(terms, "s3", null).address, "t4");
  assert.equal(helixOf(terms, "s3", null, TAB).address, "t3");
});

test("of several helix tabs or panes of a space, the newest running hx counts", () => {
  const terms = [
    term("t1", { [TAB.label]: "s3", "herdr.tab": "a" }, "hx", "live", 10),
    term("t2", { [TAB.label]: "s3", "herdr.tab": "b" }, "hx", "live", 30),
    term("t3", { [TAB.label]: "s3", "herdr.tab": "c" }, "fish", "live", 40),
    term("t4", { [LABEL]: "s3" }, "hx", "live", 10),
    term("t5", { [LABEL]: "s3" }, "hx", "live", 20),
  ];
  assert.equal(helixTab(terms, [], "s3", null).tab, "b");
  assert.equal(helixOf(terms, "s3", null).address, "t5");
  // Without a running hx, the newest tab is found all the same, to be replaced.
  assert.deepEqual(helixTab(terms.slice(2), [], "s3", null), { address: "t3", tab: "c", folder: null, running: false });
});
