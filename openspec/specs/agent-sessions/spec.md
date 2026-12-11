# agent-sessions Specification

## Purpose
Makes every machine that runs workbench agents provide muster and its hooks, so each
agent works in a jj workspace and bookmark of its own.

## Requirements

### Requirement: muster on every workbench machine
A machine that imports devkit's `modules.nixos.herdr` SHALL have `muster` on the PATH
of every user.

#### Scenario: fram
- **WHEN** fram imports the module
- **THEN** `muster ls --json` runs for any user on fram

### Requirement: Hooks for every session
The module SHALL register muster's PreToolUse write gate and its Stop hook for every
Claude Code session on the machine, through the managed settings drop-in.

#### Scenario: A write into a human checkout
- **WHEN** an agent on fram first writes into a checkout outside a session
- **THEN** muster's hook tells it how to move into a session, as it does on endurance today

### Requirement: Session places
An option SHALL set `MUSTER_SESSION_PLACES` for the machine, in the environment of shells
and of Claude Code alike.

#### Scenario: hausgold sessions
- **WHEN** the option maps `/home/toph/code/hausgold` to `/home/toph/code/hausgold/sessions`
- **THEN** a session made from a hausgold checkout is created under that folder in a shell and in Claude Code alike
