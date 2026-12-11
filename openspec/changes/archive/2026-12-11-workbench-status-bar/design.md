# Design

## Context

Claude Code passes `context_window.used_percentage`, the model and, for subscribers,
`rate_limits.five_hour` and `rate_limits.seven_day` (each with `used_percentage` and
`resets_at`) to the status line command on every render. Labels on a herdr-core terminal
reach every herdr-app window. The Contracts section of change `workbench-cockpit-board`
holds the label and colour rules.

## Goals / Non-Goals

**Goals:**
- No process of its own per poll on agent machines for limits, context and model.

**Non-Goals:**
- History or charts of usage.

## Decisions

- **Labels from the status line.** The status line sets `claude.context`, `claude.limits`
  and `claude.model` with `hc label`, each only when its value changed. Rejected:
  herdr-usage-limits' approach, which starts a headless `claude` every five minutes for the
  `get_usage` control request, an API Claude Code marks as experimental; and
  herdr-context-monitor's, which parses transcripts on the window's machine only.
- **The look of the upstream mods.** The limits segment draws usage bars with a pace tick as
  herdr-usage-limits does, and the context segment a pill as herdr-context-monitor does,
  both fed from labels.
- **Breakdown in the Context panel.** The context chip toggles the right panel's Context
  panel (change `workbench-cockpit-board`), which estimates the context per category from
  the session's history on the agent's machine. The chip itself opens no popup.
- **The newest limits win.** Labels carry no time, so the limits segment stamps each value
  when it sees it change and shows the label that changed last.

## Risks / Trade-offs

- [An idle session updates no status line, so its labels age] → the limits popup shows how
  old each value is.
- [`hc label` per render adds a call per status line update] → the script sets labels only
  when a value changed, in the background with a 2 second timeout.
