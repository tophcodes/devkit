// A mod cannot import another mod's files, so shared helpers live as copies in several mods.
// README.md names each set; this test keeps every set byte-identical.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// File name → the mods that hold a copy of it.
const COPIES = {
  "vcs.js": ["cockpit-files", "jj-history"],
  "link.js": ["remote-links", "cockpit-files", "file-finder", "session-artifacts", "agent-chat"],
  "markdown.js": ["remote-links", "cockpit-files", "file-finder", "session-artifacts", "agent-chat"],
  "text.js": ["remote-links", "cockpit-files", "file-finder", "session-artifacts", "agent-chat"],
  "segment.js": ["sb-limits", "sb-machines", "sb-session"],
  "anchor.js": ["sb-limits", "sb-machines", "sb-session"],
  "format.js": ["sb-limits", "sb-context", "sb-session"],
  "board.js": ["change-board", "change-issue"],
  "repo-view.js": ["wb-side", "change-issue", "cockpit-files", "jj-history"],
  "patch.js": ["diff-view", "cockpit-files"],
  "system.js": ["session-artifacts", "cockpit-files"],
  "github.js": ["wb-side", "cockpit-files"],
  "helix.js": ["cockpit-files", "wb-tabs", "session-artifacts"],
  "helixopen.js": ["cockpit-files", "session-artifacts"],
  "agent.js": ["sb-session", "sb-context", "context-facey", "session-artifacts", "cockpit-files", "jj-history"],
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
