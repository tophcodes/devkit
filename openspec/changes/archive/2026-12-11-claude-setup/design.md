# Design

## Context

Claude Code loads a plugin from a directory with `.claude-plugin/plugin.json`, `skills/`, `commands/` and `hooks/hooks.json`, and prefixes its skills and commands with the plugin name. Home Manager's `programs.claude-code.plugins` passes each plugin to Claude Code with `--plugin-dir`. Rules are no part of a plugin; Claude Code reads them from `~/.claude/rules/`, recursively.

## Goals / Non-Goals

**Goals:**
- One place per feature, holding everything that feature needs.
- One name prefix, `devkit:`, for every skill and command.

**Non-Goals:**
- Features from other repositories. Only devkit's own `claude/` directory is read.
- The status line. It writes into `~/.claude/settings.json` and keeps its own option.

## Decisions

- **One plugin for all features.** One plugin per feature would prefix every skill with its feature name (`popup-terminal:popup-terminal`). One plugin gives a single prefix. The cost: Claude Code's `/plugin` menu can only switch all of devkit at once; single features are switched in Nix and need a rebuild.
- **A feature is a plain attribute set.** `feature.nix` takes `{pkgs, packages}` and returns data. The module does all wrapping and merging, so there is no exported builder function to keep stable. A builder becomes worth it once another repository contributes features.
- **Hooks are merged in Nix.** Each feature keeps the `hooks.json` shape with `script` in place of `command`. The module wraps every script with its own feature's `runtimeInputs` and concatenates the lists per event, so features never share a `PATH`.
- **Features are kept in `claude/`.** `packages/` holds derivations; a feature references the CLIs there (`pt`, `prose-check`) instead of being one.

## Risks / Trade-offs

- Renamed skills and commands break habits and text that names them → the infra rule is updated in the same rollout; other references resolve because Claude Code also lists the prefixed name.
- Skills OpenSpec generates refer to each other without the prefix → Claude Code still finds them; rewriting the references at build time is the upgrade path if that causes misses.

## Migration Plan

Push devkit, bump the devkit input in infra and run `just switch hm`. Home Manager removes the old per-skill links under `~/.claude/skills/` and the old plugins. Rollback: switch to the previous Home Manager generation.
