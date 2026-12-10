## Purpose

Defines the labels the Claude Code hooks put on an agent's terminal, which the board, the
monitor and the sidebar read to tell what each agent works on.

## ADDED Requirements

### Requirement: Change label
When a session starts and after each write, the hooks SHALL set the label `herdr.change`
to the name of the jj workspace or bookmark the session works in, if
`openspec/changes/<name>/` exists in its repository, and SHALL remove the label otherwise.

#### Scenario: A workspace named after a change
- **WHEN** a session starts in a jj workspace named `retire-nomad` and `openspec/changes/retire-nomad/` exists
- **THEN** its terminal carries `herdr.change=retire-nomad`

#### Scenario: The main checkout
- **WHEN** a session starts in a checkout whose workspace and bookmarks name no change
- **THEN** its terminal carries no `herdr.change` label

### Requirement: Touched label
When a session without a change label writes a file under `openspec/changes/<name>/`,
the hooks SHALL add `<name>` to the label `herdr.touched`. The sidebar SHALL show each
touched change as a mark on the agent.

#### Scenario: A rogue agent
- **WHEN** an agent in the main checkout edits `openspec/changes/retire-nomad/tasks.md`
- **THEN** the sidebar shows the agent with the mark `→ retire-nomad`

### Requirement: Declared tasks
An agent that starts work on a change SHALL be able to declare the task IDs it takes on.
The declaration SHALL be kept as the label `herdr.tasks`, and progress SHALL be counted
from those tasks' checkboxes in the change's `tasks.md`.

#### Scenario: Progress
- **WHEN** an agent declared tasks 2.1, 2.2 and 2.3 and 2.1 is checked
- **THEN** the monitor shows 1 of 3 for that agent
