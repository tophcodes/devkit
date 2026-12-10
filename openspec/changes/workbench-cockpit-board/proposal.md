# Proposal

## Why

The workbench gives every tab an explorer sidebar and a Helix instance that the mods drive
through key presses. Toph works through agents and rarely edits code by hand, so the
editor goes unused and the explorer's commit-range history is more than a review needs.
In a repository that uses OpenSpec, the open changes and who works on them are the
overview Toph needs, and the workbench shows none of it.

## What Changes

- The sidebar lists hosts, their spaces, each space's tabs and each tab's panes. A space
  is a project folder. A new space starts from a picker of recent spaces with a path
  input.
- A tab holds one agent, always in its first pane. Further panes are allowed.
- The area beside the sidebar holds two views, **Agent** (cockpit) and **Board**, with a
  switch at its top centre. A space whose folder has `openspec/` opens on the board,
  every other space on the agent view. A key and the switch override this per space,
  and the override persists.
- The cockpit shows the focused agent at full size. A column beside it shows the tasks
  of the change the agent works on and the project's file tree, marked with what changed
  since the agent's first write. A click on a file opens it read-only in a popup: a
  changed file as its diff, any other file as its content.
- The board shows the open changes as cards in the columns idea, proposed, in progress
  and archived, derived from the change's files and agents. A card lists its agents; a
  click on one opens it in the cockpit.
- An `idea` OpenSpec schema with a single `idea.md` artifact, shipped by devkit, makes an
  idea a change of its own.
- The Claude Code hooks label each agent with the change it works on, taken from its jj
  workspace or bookmark. An agent without one that writes into a change's folder gets a
  second label naming that change.
- A monitor at the bottom of the sidebar lists every running agent with its state, whether
  it waits for input and its progress on the tasks it took on.
- A Ctrl-click on a file in any terminal, local or remote, opens images and Markdown
  (with its relative images) in a popup and every other file in the system viewer.
- **BREAKING**: the explorer mod and the per-tab Helix integration are removed.

## Capabilities

### New Capabilities

- `workbench`: the layout: sidebar hierarchy, space picker, one agent per tab, the
  agent/board switch, the cockpit and the agent monitor.
- `change-board`: the board of OpenSpec changes, the status derivation and the `idea`
  schema.
- `agent-labels`: the labels the hooks put on an agent's terminal (change, touched
  change, declared tasks).
- `file-viewer`: opening a clicked file in a popup or the system viewer, from any
  machine.

### Modified Capabilities

None.

## Impact

- `herdr/layouts/workbench.json`, `herdr/mods/*`, `herdr/README.md`, `modules/herdr.nix`.
- `packages/claude-herdr-status`: new labels.
- `templates/*/openspec/`: the `idea` schema.
- The Helix overlay in `packages/helix` loses its only consumer. Removing it is a
  separate change.

## Out of scope

- The look of the layout (fonts, colours, frames). It gets decided before the layout
  tasks start and is recorded in design.md.
- The native chat view (change `agent-chat-view`).
