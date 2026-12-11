# agent-labels Specification

## Purpose
Defines the labels the Claude Code hooks and `herdr-claim` put on an agent's terminal,
which the workbench mods read to tell what each agent works on.

## Requirements

### Requirement: Change label
When a session starts and after each write, the hooks SHALL set the label `herdr.change` to
the OpenSpec change the session works on and SHALL remove the label when there is none. In
a jj repository at the session's `herdr.folder`, the change SHALL be the first of these
names that has a folder in `openspec/changes/`: the local bookmarks on the nearest
bookmarked commits at or below `@` that trunk does not contain, then the workspace name.

#### Scenario: A workspace named after a change
- **WHEN** a session starts in a jj workspace named `retire-nomad` and `openspec/changes/retire-nomad/` exists
- **THEN** its terminal carries `herdr.change=retire-nomad`

#### Scenario: The main checkout
- **WHEN** a session starts in a checkout whose workspace and bookmarks name no change
- **THEN** its terminal carries no `herdr.change` label

### Requirement: Touched label
When a session without a change label writes a file under `openspec/changes/<name>/`, the
hooks SHALL add `<name>` to the label `herdr.touched`, newest first, separated by ":".

#### Scenario: An agent in the main checkout
- **WHEN** an agent in the main checkout edits `openspec/changes/retire-nomad/tasks.md`
- **THEN** its terminal carries `herdr.touched=retire-nomad`

### Requirement: Declared tasks
`herdr-claim <change> <task-id>...` SHALL set the label `herdr.tasks` on the caller's
terminal to `<change>:<id>,<id>,...`, and `herdr-claim --clear` SHALL remove it. A task id
that is no checkbox line of the change's `tasks.md` SHALL make it fail with exit code 2 and
set nothing.

#### Scenario: A claim
- **WHEN** an agent runs `herdr-claim retire-nomad 2.1 2.2`
- **THEN** its terminal carries `herdr.tasks=retire-nomad:2.1,2.2`

#### Scenario: An unknown task
- **WHEN** an agent runs `herdr-claim retire-nomad 9.9` and the change has no task 9.9
- **THEN** it exits with 2 and the label stays as it was

### Requirement: Transcript label
At session start and on each prompt, the hooks SHALL set the label `claude.transcript` to
the session's transcript file when it differs from the label.

#### Scenario: A cleared session
- **WHEN** the person runs `/clear` and sends a prompt
- **THEN** `claude.transcript` names the new session's transcript file
