# file-finder Specification

## Purpose
Finds a file in the focused repository by a fuzzy query and opens it in the workbench's
file viewer, on whatever machine the space belongs to.

## Requirements

### Requirement: Opening the finder
`ctrl-shift-f` (`mod.open:file-finder`) SHALL open the finder as a popup and close it
again. Up and Down SHALL move the selection and Esc SHALL close the popup.

#### Scenario: Toggling
- **WHEN** the finder is open and the person presses `ctrl-shift-f`
- **THEN** the finder closes

### Requirement: File list
The finder SHALL list the files `rg --files --hidden` reports under the repository root,
excluding `.git` and `.jj`, on the space's machine. The repository SHALL be the one the
focused terminal is in, else the space's folder; its root SHALL be the jj root, else the
git root, else that folder.

#### Scenario: A jj workspace without .git
- **WHEN** the focused terminal works in a jj workspace that has no `.git`
- **THEN** the finder lists the files under the workspace's jj root

### Requirement: Fuzzy matching
The finder SHALL match query words in any order, each as a subsequence of the path, and
SHALL rank matches in the file name above matches in folders.

#### Scenario: Two words
- **WHEN** the person types `spec board`
- **THEN** `openspec/changes/workbench-cockpit-board/specs/change-board/spec.md` is among the first matches

### Requirement: Opening
Enter SHALL open the selected file in the workbench's file viewer and close the finder.
Files opened through the finder SHALL be listed first on an empty query, newest first,
kept per machine and repository root.

#### Scenario: Reopening
- **WHEN** the person opens the finder after opening `README.md` through it
- **THEN** `README.md` is the first entry before anything is typed

### Requirement: Large repositories
When a repository has more files than one reply holds, the finder SHALL ask the space's
machine for the files matching the query at every pause in typing, and SHALL rank only
what comes back.

#### Scenario: A large remote repository
- **WHEN** the space is on fram and its repository has 200 000 files
- **THEN** typing narrows the list without copying the full file list to the window's machine
