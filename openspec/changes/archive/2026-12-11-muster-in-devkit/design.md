# Design

## Context

The fleet's muster aspect is a home-manager module. It installs the binary from the
`muster` flake input and merges the hooks into `~/.claude/settings.json` on every
activation, because that file is hand-maintained. devkit's `modules.nixos.herdr` already
registers the `claude-herdr-status` hooks system-wide through
`/etc/claude-code/managed-settings.d/60-herdr.json`.

## Goals / Non-Goals

**Goals:**
- One place that makes a machine ready for workbench agents.

**Non-Goals:**
- Per-user muster configuration.

## Decisions

- **Managed settings instead of merging into the user's settings.** The hooks go into a
  drop-in `61-muster.json` next to `60-herdr.json`. Claude Code reads managed settings
  for every user and session, and nothing rewrites a user's file. Rejected: carrying the
  home-manager merge over, which needs home-manager on every machine.
- **The binary from the flake input.** The write gate runs before every agent write, so
  a missing binary would silently disable it; a store path cannot go missing.
- **`MUSTER_SESSION_PLACES` system-wide.** `environment.sessionVariables` reaches shells;
  the managed settings' `env` reaches Claude Code and its hooks.

## Risks / Trade-offs

- [Hooks registered twice on endurance while the fleet aspect still exists] → the fleet
  follow-up removes the aspect in the same deploy that imports the devkit module.
- [A muster too old for the Stop hook subcommand exits 2, which Claude Code reads as
  "do not stop"] → the Stop hook maps every failure to exit 1, as the fleet aspect does.
