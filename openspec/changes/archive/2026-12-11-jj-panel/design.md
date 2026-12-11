# Design

## Context

The hooks label each agent terminal with `herdr.folder`, the repository root of its
workspace, and the sidebar publishes per session the checkouts it works in. Change
`workbench-cockpit-board` defines the rail, the project view picker and the Contracts
every mod keeps.

## Goals / Non-Goals

**Goals:**
- The history a session sees in its own workspace, readable at a glance.

**Non-Goals:**
- Replacing lazyjj or the jj CLI for writes.

## Decisions

- **Read from the session's checkout.** Every jj call runs with `-R <checkout>` on the
  repository's machine, so `@` is the session's working copy. Rejected: reading from the
  space folder, which is the human's checkout.
- **`--ignore-working-copy` on every call.** The panel never snapshots, so it cannot race
  an agent's writes or add operations. The shown working copy is as of the last snapshot
  jj made for the agent.
- **Agent's work revset**: `fork_point(trunk() | @)::@`. The jj log view passes no `-r`, so
  `revsets.log` applies.
- **One template, parsed in JS.** A `jj log` template with field separators gives change
  ID, commit ID, parents, description, bookmarks and `working_copies`; the lane layout
  follows git-panel's `lanes.js`.
- **Shared data layer.** `vcs.js` holds the history and op log reads; the Files panel holds
  an identical copy.

## Risks / Trade-offs

- [A working copy newer than its last snapshot is not shown] → the agent's next command
  snapshots it, and the panel reads again on the new operation.
- [Large repositories under the default revset] → the panel passes `--limit 500` and says
  so in the last row.
