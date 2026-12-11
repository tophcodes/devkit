# Proposal

## Why

The same commands come up per project again and again: `just check`, a deploy, a
dev server. Typing them into a new tab each time costs more than a click on a saved
action.

## What Changes

- A segment of the workbench's bottom bar opens a list of saved actions for the
  focused space's project.
- An action runs a command in a new tab or as a background job on the space's machine;
  a job's output opens on click.
- Actions are kept per project folder and edited in a dialog.

## Capabilities

### New Capabilities

- `quick-actions`: saved per-project commands, how they run and where their output goes.

### Modified Capabilities

None.

## Impact

- `herdr/mods/quick-actions/`, `herdr/README.md`.
- Adapts herdr-powertools' quick-actions (MIT, from dougcunha/herdr-mods); listed in
  `herdr/NOTICE`.
- Needs herdr-app 0.1.21 or later (change `workbench-cockpit-board`, task 0.1).

## Out of scope

- Writing actions with an agent.
