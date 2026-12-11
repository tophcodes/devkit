## Purpose

Shows the jj history of the focused agent's repository in the cockpit, as seen from the
agent's own workspace, without changing the repository.

## ADDED Requirements

### Requirement: History tab
The cockpit column SHALL offer the tabs Files and History. History SHALL show the jj
history of the repository named by the focused agent's `herdr.folder` label, read from
that folder.

#### Scenario: An agent in a muster workspace
- **WHEN** the focused agent works in `~/sessions/retire-nomad/infra-retire-nomad`
- **THEN** History shows the graph with that workspace's working copy as `@`

### Requirement: Agent's work by default
History SHALL show by default the commits from the fork point of `@` and the trunk up
to `@`, with the fork point itself.

#### Scenario: Three commits on a bookmark
- **WHEN** the agent made three commits on top of `main`
- **THEN** History shows those three, the working copy and the `main` commit they fork from

### Requirement: Default revset switch
A switch in the tab SHALL replace the agent's work with the revset `jj log` uses without
arguments in that repository, and back.

#### Scenario: Configured log revset
- **WHEN** the repository's jj config sets `revsets.log`
- **THEN** the switched view shows exactly the commits `jj log` shows in that folder

### Requirement: Commit rows
Every row SHALL show the change ID, the first line of the description, the bookmarks and
the workspaces whose working copy the commit is, drawn on lanes of the commit graph.

#### Scenario: Two workspaces
- **WHEN** the working copies of workspaces `default` and `retire-nomad` are both in the shown range
- **THEN** each carries a `<name>@` marker

### Requirement: Diff on click
A click on a commit SHALL open its diff in the workbench's read-only diff popup.

#### Scenario: A commit
- **WHEN** the person clicks a commit row
- **THEN** the popup shows that commit's changes against its parent

### Requirement: Operation log
The tab SHALL offer a view of the repository's operation log with each operation's time
and description.

#### Scenario: After a rebase
- **WHEN** the agent ran `jj rebase`
- **THEN** the operation log view lists that operation first

### Requirement: Read only
The panel SHALL run no jj or git command that changes the repository, and SHALL read
without snapshotting any working copy.

#### Scenario: An agent writes while the panel refreshes
- **WHEN** the panel refreshes while the agent has unsaved edits in its workspace
- **THEN** jj's operation log gains no snapshot operation from the panel
