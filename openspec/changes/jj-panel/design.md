# Design

## Context

`herdr/mods/explorer/vcs.js` already reads jj and git history with a `jj log` template
and lists muster workspaces through `muster ls --json`. The hooks label each agent
terminal with `herdr.folder`, the repository root of its workspace. Change
`workbench-cockpit-board` defines the cockpit column, the diff popup and the Contracts
every mod keeps.

## Goals / Non-Goals

**Goals:**
- The history an agent sees in its own workspace, readable at a glance.

**Non-Goals:**
- Replacing lazyjj or the jj CLI for writes.

## Decisions

- **Read from the agent's folder.** Every jj call runs with `-R <herdr.folder>` on the
  agent's machine, so `@` is the agent's working copy. Rejected: reading from the space
  folder, which is the human's checkout.
- **`--ignore-working-copy` on every call.** The panel never snapshots, so it cannot
  race an agent's writes or add operations. The shown working copy is as of the last
  snapshot jj made for the agent.
- **Agent's work revset**: `fork_point(trunk() | @)::@`. The switch uses no `-r`, so
  `revsets.log` applies.
- **One template, parsed in JS.** A `jj log` template with field separators gives change
  ID, commit ID, parents, description, bookmarks and `working_copies`; the lane layout
  follows git-panel's `lanes.js`.
- **The data layer stays shared.** `vcs.js` gets the history and op log functions; the
  explorer's copy goes away with the explorer, and the cockpit and the history tab use
  the same file.

## Risks / Trade-offs

- [A working copy newer than its last snapshot is not shown] → the row of `@` shows the
  snapshot time.
- [Large repositories under the default revset] → the panel passes `--limit 500` and
  says so in the last row.
