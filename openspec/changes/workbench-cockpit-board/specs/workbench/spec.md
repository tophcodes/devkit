## Purpose

Defines the herdr workbench layout: how hosts, spaces, tabs and agents are arranged, and
the two views an agent's work is seen through.

## ADDED Requirements

### Requirement: Sidebar hierarchy
The sidebar SHALL list each host, under it the host's spaces, under each space its tabs
and under each tab its panes. A space SHALL stand for one project folder.

#### Scenario: Two hosts
- **WHEN** spaces run on endurance and on fram
- **THEN** the sidebar shows both hosts, each with its own spaces beneath it

### Requirement: New space picker
Creating a space SHALL open a picker of recently used spaces with a path input. An empty
input SHALL create the space in the home folder.

#### Scenario: A recent project
- **WHEN** the person creates a space and picks a recent entry
- **THEN** the new space opens in that entry's folder on that entry's host

#### Scenario: Empty input
- **WHEN** the person confirms the picker without a selection or a path
- **THEN** the new space opens in the home folder

### Requirement: One agent per tab
A new tab SHALL start its agent in its first pane. The person SHALL be able to add
further panes to the tab.

#### Scenario: A terminal beside the agent
- **WHEN** the person splits a tab
- **THEN** the agent stays in the first pane and the new pane holds a shell

### Requirement: Agent and board views
The area beside the sidebar SHALL show one of two views, Agent or Board, with a switch at
its top centre. A space whose folder contains `openspec/` SHALL open on Board, any other
space on Agent.

#### Scenario: An OpenSpec project
- **WHEN** the person switches to a space whose folder contains `openspec/`
- **THEN** the board is shown

### Requirement: View override
The switch and a key SHALL override the view per space. The override SHALL survive a
restart of herdr-app.

#### Scenario: Agent view in an OpenSpec project
- **WHEN** the person switches an OpenSpec space to Agent and restarts herdr-app
- **THEN** that space opens on Agent and other OpenSpec spaces still open on Board

### Requirement: Cockpit
The agent view SHALL show the focused agent at full size and beside it a column with the
tasks of the agent's change, when it has one, above the project's file tree. The tree
SHALL mark every file changed since the agent's first write.

#### Scenario: An agent without a change
- **WHEN** the focused agent has no change label
- **THEN** the column shows only the file tree

### Requirement: Files from the tree
A click on a file in the cockpit's tree SHALL open it read-only in a popup: a changed file
as its diff against the agent's first-write base, any other file as its content.

#### Scenario: A changed file
- **WHEN** the person clicks a file the agent changed
- **THEN** a popup shows its diff, and Escape closes it

### Requirement: Agent monitor
The bottom of the sidebar, below the host tree, SHALL list every running agent with its state, SHALL make an
agent that waits for input stand out, and SHALL show its progress on the tasks it
declared.

#### Scenario: An agent asks
- **WHEN** an agent in a tab that is not shown waits for input
- **THEN** the monitor marks it, and a click on it shows that agent in the cockpit
