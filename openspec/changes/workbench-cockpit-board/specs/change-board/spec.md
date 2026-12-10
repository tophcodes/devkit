## Purpose

Shows a repository's OpenSpec changes as cards on a board whose columns follow each
change's progress, together with the agents working on them.

## ADDED Requirements

### Requirement: Columns
The board SHALL have the columns idea, proposed, in progress and archived, and SHALL
show each change of the space's repository as one card in exactly one column.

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
A card SHALL list the agents whose change label names its change. A click on an agent
SHALL switch the space to the agent view with that agent focused.

#### Scenario: Jumping to an agent
- **WHEN** the person clicks an agent on a card
- **THEN** the cockpit shows that agent and the space's override is Board, so the switch returns to the board

### Requirement: Idea schema
devkit SHALL ship an OpenSpec schema `idea` whose only artifact is `idea.md`. Changing a
change's schema from `idea` to `spec-driven` SHALL move its card out of the idea column.

#### Scenario: Promoting an idea
- **WHEN** a change's `.openspec.yaml` changes from `schema: idea` to `schema: spec-driven` and loses its `skip_specs: true` line
- **THEN** its card moves to proposed
