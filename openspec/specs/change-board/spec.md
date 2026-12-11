# change-board Specification

## Purpose
Shows a repository's OpenSpec changes as cards on a board whose columns follow each
change's progress, with the agents working on them, and shows one change like a GitHub
issue beside the board and in the right panel.

## Requirements

### Requirement: Board view
A click on a project in the sidebar SHALL show the board view for that project's
repository on its machine, headed by the project's mark and name. A click on a session,
and any change of the shown tab within the shown space, SHALL return to the tabs view.

#### Scenario: Opening a board
- **WHEN** the person clicks the infra project, registered on fram
- **THEN** the work area shows the board of infra's changes, read on fram

#### Scenario: Back to the session
- **WHEN** the board shows and the person clicks a session
- **THEN** the work area shows that session's tabs

### Requirement: Columns
The board SHALL have the columns idea, proposed, in progress and archived, side by side,
and SHALL show each change of the repository as one card in exactly one column.

#### Scenario: A repository with changes
- **WHEN** the board opens for a repository with open and archived changes
- **THEN** every change appears once, each in one column

### Requirement: Status derivation
The board SHALL place a change by these rules, first match wins: in archived when it lies
under `openspec/changes/archive/`; in idea when its schema is `idea`; in progress when an
agent works on it or at least one task is done; in proposed otherwise.

#### Scenario: Tasks started
- **WHEN** a change has 3 of 15 tasks done and no agent
- **THEN** its card is in progress

#### Scenario: Nothing started
- **WHEN** a change has no task done and no agent
- **THEN** its card is in proposed

### Requirement: Ready to archive
A change in progress with every task done SHALL carry a mark saying it is ready to
archive.

#### Scenario: All tasks done
- **WHEN** a change has 3 of 3 tasks done
- **THEN** its card is in progress and carries the mark

### Requirement: Agents on cards
A card SHALL list the agents whose `herdr.change` label names its change. A click on an
agent SHALL focus that agent.

#### Scenario: Focusing an agent
- **WHEN** the person clicks an agent on a card
- **THEN** herdr-app focuses that agent's terminal

### Requirement: Change selection
A click on a card SHALL select its change and show its detail beside the board; a click on
the selected card SHALL clear the selection. The detail SHALL show only while a change of
the shown repository is selected; without one the board SHALL take the full width.

#### Scenario: Clearing the selection
- **WHEN** the person clicks the selected card
- **THEN** the detail hides and the board takes the full width

### Requirement: Change detail
The detail SHALL lay a change out like a GitHub issue in one column: its name, stage, task
progress and schema, the agents labelled with it, its artifacts, the proposal (an idea's
`idea.md`), the tasks as a read-only checklist, then the design and each spec delta,
folded until clicked.

#### Scenario: A change with a design
- **WHEN** the selected change has a `design.md`
- **THEN** the detail shows the design folded below the tasks, and a click unfolds it

### Requirement: Changes panel
The rail's Changes panel SHALL show one change of the project view's repository as the
change detail does, with a picker of the repository's changes on top, open ones first. The
picker SHALL start on the change the focused terminal's `herdr.change` label names when
that terminal works in the shown repository, and SHALL follow that label until the person
picks another change by hand.

#### Scenario: A hand pick
- **WHEN** the agent's label names `retire-nomad` and the person picks `quick-actions`
- **THEN** the panel shows `quick-actions`, also after the agent's label changes

### Requirement: Idea schema
devkit SHALL ship an OpenSpec schema `idea` whose only artifact is `idea.md`. Changing a
change's schema from `idea` to `spec-driven` SHALL move its card out of the idea column.

#### Scenario: Promoting an idea
- **WHEN** a change's `.openspec.yaml` changes from `schema: idea` to `schema: spec-driven` and loses its `skip_specs: true` line
- **THEN** its card moves to proposed
