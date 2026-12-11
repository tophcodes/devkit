// Copyright 2026 Stefano Ginella
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
// Modified from the parse.test.mjs of the machine-stats mod of herdr-powertools.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SH, parseSh, shownKey, nextDelay } from "./stats.js";

test("macOS", () => {
  const s = parseSh("host=vasa.local\nos=mac\ncpu=27\nram=80.1\ndisk=94\n");
  assert.deepEqual(s, { os: "mac", host: "vasa", cpu: 27, ram: 80.1, disk: 94 });
});

test("Linux with nothing but /proc and df", () => {
  const s = parseSh("host=fram\nos=linux\ncpu=3\nram=20\ndisk=50\n");
  assert.deepEqual(s, { os: "linux", host: "fram", cpu: 3, ram: 20, disk: 50 });
});

test("a value the machine can't tell stays null, the rest is kept", () => {
  const s = parseSh("os=linux\nram=\ndisk=50\n");
  assert.deepEqual([s.cpu, s.ram, s.disk, s.host], [null, null, 50, null]);
});

test("values past 0..100 are clamped", () => {
  const s = parseSh("os=linux\ncpu=100.4\nram=-1\n");
  assert.deepEqual([s.cpu, s.ram], [100, 0]);
});

test("an answer without os= is no answer", () => {
  assert.equal(parseSh("sh: 1: syntax error"), null);
  assert.equal(parseSh(""), null);
});

test("the sh script never uses shell arithmetic (it ends the script on an empty read)", () => {
  assert.ok(!SH.includes("$(("), "use awk for numbers read from files");
});

test("the script reads no GPU", () => {
  assert.doesNotMatch(SH, /nvidia|ioreg|gpu/i);
});

test("Linux CPU sums print as whole numbers past 2^31 (mawk would print 1.23457e+10)", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ms-"));
  try {
    const stat = join(dir, "stat");
    writeFileSync(stat, "cpu  9000000000 0 3000000000 345678912 100 0 5 0 0 0\ncpu0 1 2 3 4\n");
    const cpu = SH.match(/^ *cpu\(\) \{.*\}$/m)[0].replaceAll("/proc/stat", '"$1"');
    const out = execFileSync("sh", ["-c", `${cpu}\ncpu "$1"`, "sh", stat]).toString();
    assert.equal(out, "12345679017 345679012\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the script runs on this machine and parses", { skip: process.platform !== "linux" }, () => {
  const s = parseSh(execFileSync("sh", ["-c", SH]).toString());
  assert.equal(s.os, "linux");
  for (const k of ["cpu", "ram", "disk"]) assert.ok(s[k] >= 0 && s[k] <= 100, `${k}: ${s[k]}`);
});

test("shownKey changes only when a drawn number does", () => {
  const a = { os: "mac", host: "vasa", cpu: 10.2, ram: 80.4, disk: 94 };
  assert.equal(shownKey(a), shownKey({ ...a, cpu: 9.6 }));
  assert.notEqual(shownKey(a), shownKey({ ...a, cpu: 11 }));
  assert.notEqual(shownKey(a), shownKey({ ...a, error: "away" }));
  assert.equal(shownKey(null), "");
});

test("a failing machine is asked less often, up to five minutes", () => {
  const max = 300000;
  assert.deepEqual([0, 1, 2, 5, 9].map((f) => nextDelay(f, 10000, max)), [10000, 20000, 40000, 300000, 300000]);
});
