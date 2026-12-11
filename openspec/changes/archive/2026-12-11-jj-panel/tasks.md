# Tasks

## 1. Data

- [x] 1.1 Add history and op log reads with `--ignore-working-copy` to `vcs.js`; verify `jj op log` gains no operation while reading in a workspace with edits
- [x] 1.2 Port the lane layout from git-panel's `lanes.js` with its tests; verify the tests pass under node

## 2. Panel

- [x] 2.1 Add `jj-history` as the rail's Version control panel, following the project view picker; verify `herdr-app check`
- [x] 2.2 Show the agent's work and the switch to the default revset; verify both against `jj log` in a muster workspace on fram
- [x] 2.3 Show bookmarks and `<name>@` markers on rows and open the diff dialog on click; verify with two workspaces in one range
- [x] 2.4 Add the Operations view; verify after a `jj rebase` in an agent's workspace
- [x] 2.5 Describe the panel in `herdr/README.md`; verify `prose-check herdr/README.md`
