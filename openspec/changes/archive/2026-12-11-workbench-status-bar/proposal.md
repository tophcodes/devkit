# Proposal

## Why

Toph checks a few things while agents run: which session is in front of him, how full
its context is, how much of the Claude Code rate limits is left, and which model the
agent runs. None of it shows in the workbench without a status bar; the rate limits only
reach a cache file on the machine of each session.

## What Changes

- The bottom bar of the workbench gets four segments, left to right:
  - **Session**: the shown space's name, its muster session's repositories and the
    agent's folder; a click opens the session's details.
  - **Context**: used percent of the session agent's context window; a click toggles the
    right panel's Context panel, which breaks the context down by category.
  - **Limits**: used percent of the 5 hour and the weekly Claude Code window; a click
    opens the reset times and where the values came from.
  - **Model**: the session agent's model.
- `claude-statusline` puts the context percentage, the rate limits and the model on its
  terminal as labels, so a session on any machine reaches the bar.

## Capabilities

### New Capabilities

- `status-bar`: the workbench's bottom bar segments for the session, context, rate limits
  and model.

### Modified Capabilities

None.

## Impact

- `packages/claude-statusline`: sets three labels.
- `herdr/mods/`: `sb-session`, `sb-context`, `sb-limits`; `herdr/layouts/workbench.json`.

## Out of scope

- Agents other than Claude Code.
- Polling Claude's usage endpoint; the status line input carries the limits already.
