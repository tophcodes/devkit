# Proposal

## Why

The cockpit shows what an agent changed in its files, but not the commits it made, the
bookmarks they carry or what jj did. Agents work in jj workspaces of muster sessions, so
the history that matters is the one seen from the agent's workspace, not from the
human's checkout.

## What Changes

- The cockpit column gets two tabs, Files and History. History shows the commit graph of
  the focused agent's repository, seen from the agent's workspace.
- By default the graph holds the agent's work: the commits from where its workspace
  forked off the trunk up to its working copy. A switch shows the revset `jj log` uses
  without arguments instead.
- Every commit shows its change ID, description, bookmarks and the workspaces whose
  working copy it is. A click opens its diff in the workbench's read-only diff popup.
- A second view in the tab lists the operation log.
- The panel only reads. It runs no command that changes the repository or snapshots a
  working copy.

## Capabilities

### New Capabilities

- `jj-panel`: the read-only history tab of the cockpit: graph, revsets, workspaces,
  bookmarks and the operation log.

### Modified Capabilities

None.

## Impact

- `herdr/mods/`: the history tab, and the cockpit column of change
  `workbench-cockpit-board` gains the tab switch.
- Adapts the lane layout of herdr-powertools' git-panel (Apache-2.0); listed in
  `herdr/NOTICE`.
- Reads muster sessions through `muster ls --json` (change `muster-in-devkit` puts muster
  on every agent machine).

## Out of scope

- Commands that change the repository (describe, new, squash, push, undo).
- git repositories without jj.
