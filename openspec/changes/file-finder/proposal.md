# Proposal

## Why

Reaching a file by walking the Files tree is slow in a large repository. A fuzzy finder
over the repository's files opens any file in the workbench's file viewer in a few
keystrokes, on any machine.

## What Changes

- `ctrl-shift-f` opens a popup that lists the files of the focused repository, filtered
  fuzzily as the person types, with recently opened files first.
- Enter opens the file in the workbench's file viewer (change `workbench-cockpit-board`).
- The list comes from `rg --files` on the space's machine; the root is the jj root, else
  the git root, else the folder.

## Capabilities

### New Capabilities

- `file-finder`: the fuzzy file popup and how it finds a repository's files.

### Modified Capabilities

None.

## Impact

- `herdr/mods/file-finder/`, `herdr/keys.json`, `herdr/README.md`.
- Adapts herdr-powertools' go-to-file (Apache-2.0); listed in `herdr/NOTICE`.

## Out of scope

- Searching file contents.
