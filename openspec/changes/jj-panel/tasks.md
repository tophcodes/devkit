# Tasks

## 1. Data

- [x] 1.1 Add history and op log reads with `--ignore-working-copy` to `vcs.js`; verify `jj op log` gains no operation while reading in a workspace with edits
- [x] 1.2 Port the lane layout from git-panel's `lanes.js` with its tests; verify the tests pass under node

## 2. Tab

- [ ] 2.1 Add the Files and History tabs to the cockpit column; verify `herdr-app check`
- [ ] 2.2 Show the agent's work and the switch to the default revset; verify both against `jj log` in a muster workspace on fram
- [ ] 2.3 Show bookmarks and `<name>@` markers on rows and open the diff popup on click; verify with two workspaces in one range
- [ ] 2.4 Add the op log view; verify after a `jj rebase` in an agent's workspace
- [x] 2.5 Describe the tab in `herdr/README.md`; verify `prose-check herdr/README.md`
