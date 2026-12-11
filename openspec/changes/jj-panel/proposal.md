# Proposal

## Why

The Files panel shows what a session changed in its files, but not the commits it made,
the bookmarks they carry or what jj did. Agents work in jj workspaces of muster sessions,
so the history that matters is the one seen from the session's workspace, not from the
human's checkout.

## What Changes

- The rail's Version control panel shows the commit graph of the project view's
  repository, seen from the session's checkout.
- By default the graph holds the agent's work: the commits from where its workspace forked
  off the trunk up to its working copy. A switch shows the revset `jj log` uses without
  arguments, or the operation log.
- Every commit shows its change ID, description, bookmarks and the workspaces whose working
  copy it is. A click opens its diff in the workbench's read-only diff dialog.
- The panel only reads. It runs no command that changes the repository or snapshots a
  working copy.

## Capabilities

### New Capabilities

- `jj-panel`: the read-only Version control panel: graph, revsets, workspaces, bookmarks
  and the operation log.

### Modified Capabilities

None.

## Impact

- `herdr/mods/jj-history/`, `herdr/mods/diff-view/`, the rail of change
  `workbench-cockpit-board`.
- Adapts the lane layout of herdr-powertools' git-panel (Apache-2.0); listed in
  `herdr/NOTICE`.

## Out of scope

- Commands that change the repository (describe, new, squash, push, undo).
- git repositories without jj.
