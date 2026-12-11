# workbench Specification

## Purpose
Defines the herdr workbench layout: the sessions and projects in its sidebar, the session
bar, the panels of its right-edge rail, and how files of a session open in Helix.

## Requirements

### Requirement: Layout
The workbench SHALL be the herdr-app layout `herdr/layouts/workbench.json`, a clone of
herdr-app's shipped `main` layout. It SHALL hold, left to right, the sidebar, the work
column and the rail. The work column SHALL hold the session bar on top, the view stack in
the middle and the status bar at the bottom. The view stack SHALL hold the tabs view (the
shown tab's panes and the right panel) and the board view.

#### Scenario: Layout rules in CI
- **WHEN** `just check` runs
- **THEN** `layouts/workbench.test.mjs` checks the layout against herdr-app's layout rules and fails for a mod that is neither in `herdr/mods/` nor shipped with herdr-app

### Requirement: Sessions list
The sidebar's upper list SHALL show the active sessions of every connected machine in one
list, one herdr space being one session. Each session SHALL take a full-width row with its
name, its agents' state, the registered projects it works in (else its folder), and its
machine when that is another one than the window's. A "+" in the list's header SHALL start
a new session, and a click on a row SHALL show the session's tabs.

#### Scenario: Two machines
- **WHEN** sessions run on endurance and on fram
- **THEN** both appear in the one list, the fram session's row naming fram

### Requirement: Session change progress
A session's row SHALL show the tasks of the OpenSpec change its agent's `herdr.change`
label names as a segmented bar, one segment per task, the done ones filled.

#### Scenario: A session on a change
- **WHEN** a session's agent carries `herdr.change=retire-nomad` and 3 of 15 tasks of that change are done
- **THEN** its row shows a bar of 15 segments with 3 filled

### Requirement: Machine state on sessions
A machine that is not connected SHALL show its state on each of its sessions' rows, or on a
line of its own when it has none. A click on that state SHALL connect a rebuilt machine,
show the login steps of one that needs a login, or open the machine settings.

#### Scenario: A machine that needs a login
- **WHEN** fram needs a login and the person clicks its state
- **THEN** the sidebar shows fram's login steps

### Requirement: Session projects
A session SHALL work in a registered project when one of its folders lies in the project's
repository on the same machine. Its folders SHALL be the space's folder and the
`herdr.folder` and `herdr.folders` labels of its terminals. A folder in a jj workspace
SHALL count as a folder of the workspace's main repository.

#### Scenario: A muster workspace
- **WHEN** a session's agent works in `~/sessions/wb-integrate/devkit-wb-integrate`, a jj workspace of `~/code/devkit`, and devkit is a registered project
- **THEN** the session's row names devkit

### Requirement: Popup terminals
The sessions list SHALL list under a session's row each running terminal whose `pt.space`
label names that session's space, by its `pt.title` label. The sidebar SHALL open each
such terminal once as a dialog over the work area when its session is shown, and a click
on its line SHALL open it again.

#### Scenario: A pt popup
- **WHEN** an agent runs `pt --name review tuicr` in a shown session
- **THEN** a dialog over the work area shows the popup terminal, and the session's row lists "review" until the terminal ends

### Requirement: Projects list
The sidebar's lower list SHALL show the registered projects of every connected machine,
each with its name, colour, icon (one of herdr-app's shipped program icons, else a letter
mark), machine, GitHub link (from the repository's `origin` remote) and the number of
sessions working in it. A bar in the project's colour SHALL mark the projects the active
session works in.

#### Scenario: The active session's project
- **WHEN** the active session works in devkit
- **THEN** devkit's row carries a bar in devkit's colour

### Requirement: Project actions
A click on a project SHALL show the project's change board. A drag onto another row SHALL
move the project there. A right click SHALL offer Start new session, Edit and Remove, and
"+" in the list's header SHALL open the dialog that adds a project.

#### Scenario: Reordering
- **WHEN** the person drags a project onto another row
- **THEN** the project moves there in every window

#### Scenario: Editing
- **WHEN** the person picks Edit and changes the colour
- **THEN** the dialog saves the colour to the project's machine and the row shows it

### Requirement: Project registry per machine
Each machine SHALL keep the projects on it in its own
`~/.config/herdr-workbench/projects.json`. A window SHALL read that file on its own
machine and on every connected machine when it starts, every 20 seconds while visible and
when its own machine's file changes, and SHALL show the projects sorted by their `order`
number, then machine, then name.

#### Scenario: A machine that cannot be read
- **WHEN** fram stops answering
- **THEN** fram's projects stay in the list, dimmed, with their last known values

### Requirement: Project writes
A write SHALL re-read the project file, apply its change to what the file holds, and write
only if no other window wrote in between, else start over. Moving a project to another
machine SHALL add it to that machine's file and remove it from the old one. A drag SHALL
write only the moved project's new `order`.

#### Scenario: Two windows
- **WHEN** two windows edit different projects of the same machine at the same time
- **THEN** the file holds both changes

### Requirement: New session in a project
Start new session in a project's menu SHALL run `muster adopt s-<seconds in base 36>
--no-handoff` in the project's folder on its machine and open a space that runs `claude`
in the new workspace.

#### Scenario: Starting a session
- **WHEN** the person picks Start new session on the devkit project on fram
- **THEN** a new session appears whose agent runs in a fresh muster workspace of devkit on fram

### Requirement: Sidebar footer
The sidebar's footer SHALL hold the settings button only.

#### Scenario: Settings
- **WHEN** the person clicks the footer's button
- **THEN** herdr-app's settings open

### Requirement: Session bar
The bar over the work area SHALL show the shown session's tabs as editor tabs: first the
agent tab, named by the agent's `claude.model` label and marked with the agent's icon,
then, while the session's Helix tab runs hx, one tab per buffer hx has open, in hx's
order, with the file name and the path relative to the repository as tooltip.

#### Scenario: Two files open
- **WHEN** the session's hx has `README.md` and `flake.nix` open
- **THEN** the bar shows the agent tab, then `README.md` and `flake.nix`

### Requirement: Session bar actions
A click on the agent tab SHALL show the agent's tab. A click on a file tab SHALL show the
Helix tab and switch hx to that buffer. The × of a file tab SHALL close that buffer in hx;
closing the last buffer with a path SHALL quit hx unless a buffer is modified.

#### Scenario: A modified buffer
- **WHEN** the person closes the tab of a buffer with unsaved edits
- **THEN** the buffer stays open and hx shows its error

### Requirement: Helix for a session
A session SHALL have at most one Helix tab and one Helix pane, each running the devkit
Helix in the repository folder on the session's machine. The first open in the tab SHALL
start it, and later opens SHALL use its hx. The first open in the pane SHALL split a pane
off the session's agent, to the right. A tab or pane whose hx has exited SHALL be closed
and started anew on the next open.

#### Scenario: A second file
- **WHEN** the person opens a second file while the session's Helix tab runs
- **THEN** the same hx opens it and the tab is shown

### Requirement: Helix handoff keys
The devkit Helix started with `HERDR_OPEN` SHALL open the path in that handoff file on
Alt-F12, close the buffer named in `$HERDR_OPEN.close` on Alt-F8, and keep the paths of its
open buffers and its focused one in `$HERDR_OPEN.buffers`.

#### Scenario: Opening through the handoff
- **WHEN** a mod writes a path to the handoff file and presses Escape and Alt-F12
- **THEN** hx opens that path

### Requirement: Rail
The rail at the window's right edge SHALL hold the window buttons where the window draws
none, a button that shows a hidden sidebar, and the panel buttons in two groups: Files,
Version control and Changes for a repository of the session, then Shared artifacts and
Context for the session. A panel button SHALL show its panel beside the shown tab's panes
or hide it.

#### Scenario: Opening a panel
- **WHEN** the person clicks Version control
- **THEN** the right panel shows the Version control panel beside the panes

### Requirement: Rail and views
The rail SHALL leave out the panel buttons while the board view shows, and SHALL restore
each space's panel when the shown space changes.

#### Scenario: Board shown
- **WHEN** the person clicks a project and the board shows
- **THEN** the rail shows no panel buttons

### Requirement: Project view picker
Over the repository panels the right panel SHALL show a picker of the repositories the
session works in, each in the session's own checkout. A pick SHALL hold per space. Without
a pick, the repository panels SHALL show the repository the focused terminal works in, else
the session's first.

#### Scenario: Two repositories
- **WHEN** a session works in devkit and infra and the person picks infra
- **THEN** Files, Version control and Changes show infra's checkout of that session until the person picks again

### Requirement: Files panel
The Files panel SHALL show the tree of the project view's repository on its machine and
SHALL mark every file changed since the session's first write. A click on a file SHALL
open it in the session's Helix tab, a Ctrl-click (Cmd-click on macOS) in the session's
Helix pane, and a click on a deleted file SHALL open its diff in a dialog.

#### Scenario: A changed file
- **WHEN** the session's agent changed `flake.nix`
- **THEN** the tree marks `flake.nix`

### Requirement: Files menu
A right click on a file SHALL offer Open in helix, Open in helix pane, Open in default app,
View diff, View diff in helix, Show in folder, Copy path and Show on GitHub; on a folder,
Show in folder and Copy path. The diff entries SHALL be greyed out for an unchanged file,
Show in folder for a repository on another machine, and Show on GitHub, with the reason,
when no commit of the checkout on `origin` holds the file.

#### Scenario: A changed file's diff
- **WHEN** the person picks View diff on a file the agent changed
- **THEN** a dialog shows its changes since the session's first write

### Requirement: Shared artifacts panel
The Shared artifacts panel SHALL list the file paths with an extension and the URLs the
session's Claude Code agent wrote in its answers, newest mention first, each once, read
from the transcript its `claude.transcript` label names on the agent's machine. A pinned
entry SHALL also show in a Pinned group on top.

#### Scenario: A screenshot path
- **WHEN** the agent answers with `/tmp/shot.png`
- **THEN** the panel lists it on top

### Requirement: Shared artifacts actions
A click on an entry SHALL open a file through the file viewer and a URL in the browser. A
file's right-click menu SHALL offer Open in helix and Open in helix pane, greyed out for a
file that does not exist or is binary.

#### Scenario: Opening a screenshot
- **WHEN** the person clicks `/tmp/shot.png` in the panel
- **THEN** the file viewer shows the image

### Requirement: Context panel
The Context panel SHALL show what the session agent's session has put into its context,
from its history on the agent's machine: an estimated token count per category (prompts,
tool calls, tool results, replies, compaction), a timeline of events with a search and a
largest-first sort, and the text of the clicked event. It SHALL read through
`context-facey-reader` every five seconds while it is on screen.

#### Scenario: A large tool result
- **WHEN** the person sorts the timeline by size
- **THEN** the largest event comes first, and a click shows its text

### Requirement: The session's agent
The session panels and the status bar segments SHALL follow the agent of the shown space:
the focused terminal when it is an agent of that space, else the space's focused agent,
else its first agent without a parent terminal. A focused terminal without an agent SHALL
never switch them to another space's agent.

#### Scenario: hx focused
- **WHEN** the person focuses the session's Helix tab
- **THEN** Shared artifacts and Context still show the session's agent

### Requirement: Copied helpers
A helper several mods need SHALL be kept as identical copies in each of them, and a test
SHALL fail when two copies differ.

#### Scenario: A diverging copy
- **WHEN** one copy of `agent.js` is edited and the others are not
- **THEN** `just check` fails naming the differing copy
