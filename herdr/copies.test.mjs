// A mod cannot import another mod's files, so shared helpers live as copies in several mods.
// README.md names each set; this test keeps every set byte-identical.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// File name → the mods that hold a copy of it.
const COPIES = {
  "vcs.js": ["explorer", "cockpit-files", "jj-history"],
  "lanes.js": ["explorer", "jj-history"],
  "editor.js": ["explorer", "workbench-tabs", "workbench-pane"],
  "link.js": ["remote-links", "cockpit-files", "file-finder"],
  "markdown.js": ["remote-links", "cockpit-files", "file-finder"],
  "text.js": ["remote-links", "cockpit-files", "file-finder"],
  "segment.js": ["sb-limits", "sb-context", "sb-machines"],
  "format.js": ["sb-limits", "sb-context"],
};

const read = (mod, file) => readFileSync(new URL(`mods/${mod}/${file}`, import.meta.url));

for (const [file, mods] of Object.entries(COPIES)) {
  test(`${file} is identical in ${mods.join(", ")}`, () => {
    const [first, ...rest] = mods;
    const want = read(first, file);
    for (const mod of rest) {
      assert.ok(read(mod, file).equals(want), `mods/${mod}/${file} differs from mods/${first}/${file}`);
    }
  });
}
