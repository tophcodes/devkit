# jj-panel Specification

## Purpose
Shows the jj history of a session's repository in the workbench's Version control panel,
as seen from the session's own checkout, without changing the repository.

## Requirements

### Requirement: Version control panel
The rail's Version control panel SHALL show the jj history of the project view's
repository, read in the session's checkout on its machine, so `@` is the session's working
copy. Before the sidebar has published the session's repositories, it SHALL show the
repository the session agent's `herdr.folder` label names, on the machine of the agent's
space.

#### Scenario: A session in a muster workspace
- **WHEN** the shown session works in `~/sessions/retire-nomad/infra-retire-nomad`
- **THEN** the panel shows the graph with that workspace's working copy as `@`

### Requirement: Views
A switch at the top of the panel SHALL pick one of three views: Agent's work, jj log and
Operations.

#### Scenario: Switching views
- **WHEN** the person picks Operations
- **THEN** the panel lists the operation log in place of the commits

### Requirement: Agent's work
Agent's work SHALL show the commits from the fork point of `@` and the trunk up to `@`,
with the fork point itself.

#### Scenario: Three commits on a bookmark
- **WHEN** the session made three commits on top of `main`
- **THEN** Agent's work shows those three, the working copy and the `main` commit they fork from

### Requirement: Default revset
The jj log view SHALL show the revset `jj log` uses without arguments in that checkout.

#### Scenario: Configured log revset
- **WHEN** the repository's jj config sets `revsets.log`
- **THEN** the jj log view shows exactly the commits `jj log` shows in that folder

### Requirement: Commit rows
Every commit row SHALL show the change ID, the first line of the description, the
bookmarks and a `<name>@` marker for each workspace whose working copy the commit is,
drawn on lanes of the commit graph. Each view SHALL show at most 500 entries.

#### Scenario: Two workspaces
- **WHEN** the working copies of workspaces `default` and `retire-nomad` are both in the shown range
- **THEN** each carries a `<name>@` marker

### Requirement: Diff on click
A click on a commit SHALL open its changes against its first parent in the workbench's
read-only diff dialog.

#### Scenario: A commit
- **WHEN** the person clicks a commit row
- **THEN** the dialog shows that commit's changes against its first parent

### Requirement: Operation log
The Operations view SHALL list the repository's operation log, newest first.

#### Scenario: After a rebase
- **WHEN** the agent ran `jj rebase`
- **THEN** the Operations view lists that operation first

### Requirement: Read only
The panel SHALL run no jj or git command that changes the repository, and SHALL read with
`--ignore-working-copy`, so it never snapshots a working copy. It SHALL read only while it
is on screen: a local repository again on every new operation, a remote one every 10
seconds.

#### Scenario: An agent writes while the panel refreshes
- **WHEN** the panel refreshes while the agent has unsnapshotted edits in its workspace
- **THEN** jj's operation log gains no snapshot operation from the panel
