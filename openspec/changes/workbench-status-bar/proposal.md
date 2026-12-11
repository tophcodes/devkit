# Proposal

## Why

Toph checks three things while agents run: how much of the Claude Code rate limits is
left, how full the context of the session in front of him is, and whether a machine
runs out of memory or disk. None of the three shows in the workbench today; the rate
limits only reach a cache file on the machine of each session.

## What Changes

- The bottom bar of the workbench gets three segments, each a short text that opens a
  popup on click:
  - **Limits**: used percent of the 5 hour and the weekly Claude Code window, with the
    reset times in the popup.
  - **Context**: used percent of the focused agent's context window. For a chat-view
    session the popup breaks the context down by category (system prompt, tools, MCP,
    memory files, messages); for a terminal session it shows the total only.
  - **Machines**: CPU and memory of the focused space's machine in short form; the
    popup lists CPU, memory and disk of every machine.
- `claude-statusline` puts the context percentage and the rate limits on its terminal as
  labels, so a session on any machine reaches the bar.

## Capabilities

### New Capabilities

- `status-bar`: the workbench's bottom bar segments for rate limits, context and
  machine load, and their popups.

### Modified Capabilities

None.

## Impact

- `packages/claude-statusline`: sets two labels.
- `herdr/mods/`: a status bar mod and its segments; `herdr/layouts/workbench.json`.
- The per-category breakdown depends on change `agent-chat-view`, whose sessions answer
  Claude Code's `get_context_usage` control request.

## Out of scope

- GPU load.
- Agents other than Claude Code.
- Polling Claude's usage endpoint; the status line input carries the limits already.
