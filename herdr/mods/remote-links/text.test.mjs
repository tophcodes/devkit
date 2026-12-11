import { test } from "node:test";
import assert from "node:assert/strict";
import { isTextPath, languageOf, looksBinary } from "./text.js";

test("source files and known names are text", () => {
  for (const p of ["/r/main.rs", "/r/a.test.mjs", "/r/flake.nix", "/r/Makefile", "/r/.envrc", "/r/x.YAML"]) {
    assert.equal(isTextPath(p), true, p);
  }
});

test("binary and unknown types are not text", () => {
  for (const p of ["/r/doc.pdf", "/r/a.png", "/r/archive.tar.gz", "/r/blob", "/r/x.bin"]) {
    assert.equal(isTextPath(p), false, p);
  }
});

test("a NUL byte in the first KiB marks a binary file", () => {
  assert.equal(looksBinary("plain\ntext"), false);
  assert.equal(looksBinary("ab\0cd"), true);
  assert.equal(looksBinary("a".repeat(1024) + "\0"), false);
});

test("the language follows the extension or the name", () => {
  assert.equal(languageOf("/r/a.tsx"), "js");
  assert.equal(languageOf("/r/a.rs"), "rs");
  assert.equal(languageOf("/r/c.yml"), "yaml");
  assert.equal(languageOf("/r/Dockerfile"), "dockerfile");
  assert.equal(languageOf("/r/LICENSE"), "text");
});
