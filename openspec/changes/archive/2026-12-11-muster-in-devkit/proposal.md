# Proposal

## Why

The workbench links agents to changes through jj workspaces and bookmarks, and muster
creates exactly those: one bookmark per session, one workspace per repository. Today
only endurance's home-manager configuration in the fleet repository installs muster and
its Claude Code hooks, so agents on fram or under another user work without it, and the
workbench cannot rely on it.

## What Changes

- devkit takes muster as a flake input.
- The NixOS module for workbench machines (`modules.nixos.herdr`) installs muster and
  registers its Claude Code hooks, the write gate and the Stop hook, for every session on
  the machine through the managed settings drop-in, next to the `claude-herdr-status`
  hooks.
- An option sets `MUSTER_SESSION_PLACES` for the machine.
- The fleet repository drops its own muster aspect once its hosts import the devkit
  module.

## Capabilities

### New Capabilities

- `agent-sessions`: which tools and hooks a workbench machine provides so every agent
  works in a session of its own.

### Modified Capabilities

None.

## Impact

- `flake.nix` (new input `muster`), `modules/herdr-machine.nix`, `herdr/README.md`.
- Fleet repository: `modules/aspects/muster` and `home/by-host/endurance` lose their
  muster wiring in a follow-up there.

## Out of scope

- Changes to muster itself.
