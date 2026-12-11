# Design

## Context

Claude Code passes `context_window.used_percentage` and, for subscribers,
`rate_limits.five_hour` and `rate_limits.seven_day` (each with `used_percentage` and
`resets_at`) to the status line command on every render. `claude-statusline` already
writes the limits to `~/.cache/claude-code-usage.json` on its own machine. Labels on a
herdr-core terminal reach every herdr-app window. The Contracts section of change
`workbench-cockpit-board` holds the slot, label and colour rules.

## Goals / Non-Goals

**Goals:**
- No process of its own per poll on agent machines for limits and context.

**Non-Goals:**
- History or charts of usage.

## Decisions

- **Labels from the status line.** The status line sets `claude.context` and
  `claude.limits` with `hc label`. Rejected: herdr-usage-limits' approach, which starts
  a headless `claude` every five minutes for the `get_usage` control request, an API
  Claude Code marks as experimental; and herdr-context-monitor's, which parses
  transcripts on the window's machine only.
- **Breakdown from the chat view.** A chat-view session answers `get_context_usage`
  with categories; the chat mod keeps the last answer in shared state
  `agent-chat.context.<terminal>`, and the popup reads it. Terminal sessions cannot be
  asked from outside.
- **Machine load by one `exec` per machine.** Linux reads `/proc/stat`,
  `/proc/meminfo` and `df`; macOS reads `vm_stat`, `sysctl` and `df`. Polled every 10
  seconds while the window is active, backing off to 5 minutes for a machine that fails.
  The parsing follows herdr-powertools' machine-stats (Apache-2.0) without its GPU part.

## Risks / Trade-offs

- [An idle session updates no status line, so its labels age] → the popup shows how old
  each value is.
- [`hc label` per render adds a call per status line update] → the script sets labels
  only when a value changed.
