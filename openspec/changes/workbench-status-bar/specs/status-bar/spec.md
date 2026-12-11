## Purpose

Shows in the workbench's bottom bar the shown session, the focused agent's model, how much
of the Claude Code rate limits and of the focused session's context is used, and how
loaded the machines are.

## ADDED Requirements

### Requirement: Limits segment
The bar SHALL show the used percent of the 5 hour and of the weekly Claude Code window
from the most recent `claude.limits` label of any agent. A click SHALL open a popup
with both windows and their reset times.

#### Scenario: Two machines report
- **WHEN** agents on endurance and fram carry `claude.limits` labels written at different times
- **THEN** the segment shows the values of the newer label

#### Scenario: No subscriber data
- **WHEN** no agent carries a `claude.limits` label
- **THEN** the segment shows a dash and the popup says no session reported limits

### Requirement: Context segment
The bar SHALL show the used context percent of the focused agent from its
`claude.context` label, and SHALL hide the segment when the focused terminal is not an
agent.

#### Scenario: Switching agents
- **WHEN** the person focuses another agent
- **THEN** the segment shows that agent's percent

### Requirement: Context breakdown
For a chat-view session the context popup SHALL list the context by category with
tokens per category. For a terminal session the popup SHALL show the total and say that
a breakdown needs a chat-view session.

#### Scenario: A chat-view session
- **WHEN** the person opens the context popup for a chat-view session
- **THEN** the popup lists system prompt, tools, MCP, memory files and messages with their tokens

### Requirement: Machines segment
The bar SHALL show CPU and memory use of the focused space's machine in short form. A
click SHALL open a popup listing CPU, memory and disk use of every machine herdr-core
knows.

#### Scenario: An unreachable machine
- **WHEN** one machine does not answer
- **THEN** the popup marks it unreachable and shows the others

### Requirement: Session segment
The bar SHALL show at its left end the shown space's name, the repositories of the muster
session whose workspace holds the folder of the space's agent, and that agent's folder.
A click SHALL open a popup with the session's bookmark, creation time, session folder and
workspaces. A space whose folder lies in no muster session SHALL show its name and folder.

#### Scenario: A muster session
- **WHEN** the shown space's agent works in a workspace of muster session `wb-integrate`
- **THEN** the segment shows the space's name, the session's repositories and the agent's folder

#### Scenario: Outside muster
- **WHEN** the agent's folder lies in no muster workspace
- **THEN** the segment shows the space's name and the folder, and the popup says it is outside muster

### Requirement: Model segment
The bar SHALL show the focused agent's model from its `claude.model` label, left of the
context segment, and SHALL hide the segment without that label. A click SHALL open a
popup with the model id when the label carries one.

#### Scenario: Switching agents
- **WHEN** the person focuses an agent running another model
- **THEN** the segment shows that agent's model

### Requirement: Labels from the status line
`claude-statusline` SHALL set `claude.context` to the used context percent,
`claude.limits` to the rate limit windows with their reset times and `claude.model` to
the model's display name and id on every update, when it runs in a herdr-core terminal.

#### Scenario: A status line update
- **WHEN** Claude Code renders the status line in a herdr-core terminal
- **THEN** the terminal carries `claude.context` with the percent from the status line input
