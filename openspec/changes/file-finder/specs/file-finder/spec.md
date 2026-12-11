## Purpose

Finds a file in the focused space's repository by a fuzzy query and opens it in the
workbench's file viewer, on whatever machine the space belongs to.

## ADDED Requirements

### Requirement: File list
The finder SHALL list the files `rg --files --hidden` reports under the repository root,
excluding `.git` and `.jj`. The root SHALL be the jj root, else the git root, else the
space's folder.

#### Scenario: A jj workspace without .git
- **WHEN** the space's folder is a jj workspace that has no `.git`
- **THEN** the finder lists the files under the workspace's jj root

### Requirement: Fuzzy matching
The finder SHALL match query words in any order, each as a subsequence of the path, and
SHALL rank matches in the file name above matches in folders.

#### Scenario: Two words
- **WHEN** the person types `spec board`
- **THEN** `openspec/changes/workbench-cockpit-board/specs/change-board/spec.md` is among the first matches

### Requirement: Opening
Enter SHALL open the selected file in the workbench's file viewer and close the finder.
Files opened through the finder SHALL be listed first on an empty query, newest first.

#### Scenario: Reopening
- **WHEN** the person opens the finder after opening `README.md` through it
- **THEN** `README.md` is the first entry before anything is typed

### Requirement: Remote spaces
For a space on another machine the finder SHALL run on that machine and SHALL stay
usable when the repository has more files than fit one transfer, by filtering there.

#### Scenario: A large remote repository
- **WHEN** the space is on fram and its repository has 200 000 files
- **THEN** typing narrows the list without copying the full file list to the window's machine
