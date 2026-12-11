## Purpose

Keeps commands per project and runs them with one click on the machine of the space
they belong to.

## ADDED Requirements

### Requirement: Actions per project
The workbench SHALL keep a list of actions per project folder and machine, each with a
name, a command and a target (new tab or background job).

#### Scenario: Two projects
- **WHEN** `~/infra` and `~/code/devkit` each have saved actions
- **THEN** the list shows only the actions of the focused space's folder

### Requirement: Running in a tab
An action with the target tab SHALL open a new tab in the focused space and run its
command there, on the space's machine.

#### Scenario: A remote space
- **WHEN** the person runs `just check` in a space on fram
- **THEN** a new tab on fram runs `just check` in the space's folder

### Requirement: Running as a job
An action with the target job SHALL run in the background on the space's machine, SHALL
show its state in the list and SHALL open its output on click.

#### Scenario: A failed job
- **WHEN** a background action exits with a non-zero code
- **THEN** the list marks it failed and a click shows its output

### Requirement: Editing
A dialog SHALL add, change and remove actions of the focused project.

#### Scenario: A new action
- **WHEN** the person saves a new action named `deploy fram`
- **THEN** it appears in the list of the focused project
