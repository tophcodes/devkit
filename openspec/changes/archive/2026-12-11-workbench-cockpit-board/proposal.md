# Proposal

## Why

Toph works through agents, one herdr space per agent session, often on several machines at
once. herdr-app's shipped layouts show tabs and terminals, but not which project a session
works in, how far its OpenSpec change has come, which files it changed or which open
changes a repository holds. The workbench is a herdr-app layout that shows all of that
around the session's terminals.

## What Changes

- A layout `workbench`, cloned from herdr-app's shipped `main` layout, with a sidebar, a
  session bar, a work area, a rail at the right edge and a status bar.
- The sidebar lists the active sessions, one per herdr space, above the projects Toph
  registers per machine. A click on a session shows its tabs; a click on a project shows
  the project's change board.
- The session bar shows the session's agent tab and one tab per file the session's Helix
  has open.
- The rail opens one of five panels beside the terminals: Files, Version control and
  Changes for a repository the session works in, Shared artifacts and Context for the
  session.
- The change board shows a repository's OpenSpec changes in the columns idea, proposed, in
  progress and archived, with the selected change's details beside it.
- An `idea` OpenSpec schema with a single `idea.md` artifact makes an idea a change of its
  own.
- The Claude Code hooks label each agent with the change it works on and its transcript.
- A Ctrl-click on a file in any terminal, local or remote, opens images, Markdown and text
  in a dialog and every other file in the system viewer.
- **BREAKING**: the explorer mod and its per-tab Helix glue are removed.

## Capabilities

### New Capabilities

- `workbench`: the layout: sidebar, sessions and projects, session bar, rail and its
  session panels, Helix integration, and the copied helpers.
- `change-board`: the board of OpenSpec changes, the change detail, the Changes panel and
  the `idea` schema.
- `agent-labels`: the labels the hooks put on an agent's terminal.
- `file-viewer`: opening a clicked file in a dialog or the system viewer, from any
  machine.

### Modified Capabilities

None.

## Impact

- `herdr/layouts/workbench.json`, `herdr/mods/*`, `herdr/README.md`, `modules/herdr.nix`,
  `justfile` (`herdr-sync`).
- `packages/claude-herdr-status`, `packages/herdr-claim`, `packages/helix`, `packages/pt`,
  `packages/wl-clipboard-session`, `packages/context-facey-reader`.
- `templates/*/openspec/`: the `idea` schema.

## Out of scope

- The native chat view (change `agent-chat-view`).
- Quick actions (change `quick-actions`).
