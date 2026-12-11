# status-bar Specification

## Purpose
Shows in the workbench's bottom bar the shown session, how full its agent's context is,
how much of the Claude Code rate limits is used, and the agent's model.

## Requirements

### Requirement: Segment order
The bar SHALL hold, left to right, the session segment, the context segment, the limits
segment and the model segment. A segment that opens a popup SHALL open it above the bar,
aligned to its chip.

#### Scenario: A shown session
- **WHEN** a session with a Claude Code agent is shown
- **THEN** the bar shows the session on the left and the agent's model at the right end

### Requirement: Session segment
The bar SHALL show at its left end the shown space's name, the repositories of the muster
session whose workspace holds the folder of the space's agent, and that agent's folder.
A click SHALL open a popup with the session's bookmark, creation time, session folder and
workspaces. A space whose folder lies in no muster session SHALL show its name and folder.
The segment SHALL run `muster ls --json` on the space's machine when the shown space
changes and every minute.

#### Scenario: A muster session
- **WHEN** the shown space's agent works in a workspace of muster session `wb-integrate`
- **THEN** the segment shows the space's name, the session's repositories and the agent's folder

#### Scenario: Outside muster
- **WHEN** the agent's folder lies in no muster workspace
- **THEN** the segment shows the space's name and the folder

### Requirement: Context segment
The bar SHALL show the used context percent of the session's agent from its
`claude.context` label as a pill, and SHALL hide the segment when the shown space has no
agent. A click on the pill SHALL toggle the right panel's Context panel.

#### Scenario: Switching sessions
- **WHEN** the person shows another session
- **THEN** the segment shows that session's agent's percent

#### Scenario: Opening the breakdown
- **WHEN** the person clicks the context pill
- **THEN** the right panel shows the Context panel with the session's context by category

### Requirement: Limits segment
The bar SHALL show the used percent of the 5 hour and of the weekly Claude Code window
from the newest `claude.limits` label of any agent, as usage bars with a pace tick, and
narrowed to the percent alone where the block is too small. A click SHALL open a popup
with each window's usage, pace tick, percent and time to reset, and the terminal the
value came from and how old it is.

#### Scenario: Two machines report
- **WHEN** agents on endurance and fram carry `claude.limits` labels that changed at different times
- **THEN** the segment shows the values of the label that changed last

#### Scenario: No subscriber data
- **WHEN** no agent carries a `claude.limits` label
- **THEN** the segment shows a dash and the popup says no session reported limits

### Requirement: Model segment
The bar SHALL show the session agent's model from its `claude.model` label at its right
end, and SHALL hide the segment without that label.

#### Scenario: Switching sessions
- **WHEN** the person shows a session whose agent runs another model
- **THEN** the segment shows that agent's model

### Requirement: Labels from the status line
`claude-statusline` SHALL set `claude.context` to the used context percent,
`claude.limits` to the rate limit windows with their reset times and `claude.model` to
the model's display name and id as compact JSON, each when its value changed, when it runs in a herdr-core
terminal.

#### Scenario: A status line update
- **WHEN** Claude Code renders the status line in a herdr-core terminal
- **THEN** the terminal carries `claude.context` with the percent from the status line input
