# Tasks

## 0. Prerequisites

- [x] 0.1 Bump herdr-app in nix-config's `herdr-desktop` package to 0.1.21 or later; verify `herdr-app --version` on endurance
- [x] 0.2 Upgrade herdr-app on vasa to the same version; verify `herdr-app --version` there
- [x] 0.3 Add `herdr/NOTICE` listing herdr-powertools (Apache-2.0) with the files adapted from it; flockbook (MIT) gets its entry with the first file adapted from it; verify `prose-check herdr/NOTICE`
- [x] 0.4 Run the `*.test.mjs` files under `herdr/mods/` in `nix flake check`; verify `just check` fails when one test fails
- [x] 0.5 Keep the `jsconfig.json` and `*.d.ts` files that `herdr-app check` writes into mod folders out of the flake source, also in a jj workspace without `.git`; verify `just check` passes right after `herdr-app check`

## 1. Agent labels

- [x] 1.1 Set and clear `herdr.change` in `claude-herdr-status` from the session's jj workspace or bookmark; verify with `hc get <t> --json` in a workspace named after a change and in the main checkout
- [x] 1.2 Add written change names to `herdr.touched` for sessions without a change label; verify by editing a change's `tasks.md` from the main checkout
- [x] 1.3 Describe the new labels in the script's header comment; verify `prose-check` passes
- [x] 1.4 Label the terminal with the session's transcript as `claude.transcript`; verify with `hc get <t> --json` in a running session

## 2. File viewer

- [x] 2.1 Probe whether `TextView.markdown` shows images from the herdr-app home; verify by a probe mod and record the answer in this file's design
- [x] 2.2 Move the copy cache under the herdr-app home and take local files too; verify a Ctrl-click on a local and a remote PNG
- [x] 2.3 Show images and Markdown with relative images in a dialog; verify with a remote README that references an SVG
- [x] 2.4 Open other types with `open` on macOS and `xdg-open` elsewhere; verify a PDF opens on vasa
- [x] 2.5 Update the `remote-links` paragraph in `herdr/README.md`; verify `prose-check` passes

## 3. Board

- [x] 3.1 Add the `idea` schema to devkit's own `openspec/schemas/` and to every template with an `openspec/` folder; verify `openspec schema validate idea` in devkit and a template build in `just check`
- [x] 3.2 Add the `change-board` mod: read `openspec list --all --json` and `openspec status --all --json` in one `exec`, derive columns, show cards with task progress and the ready-to-archive mark; verify `herdr-app check` and the board for `~/infra`
- [x] 3.3 List agents on cards from `herdr.change` and focus one on click; verify with an agent in a change workspace
- [x] 3.4 Add `change-issue` beside the board, shown only while a change is selected; verify by selecting and clearing a card
- [x] 3.5 Add the Changes panel: `change-issue` with a change picker that follows the focused agent's `herdr.change`; verify by picking another change by hand

## 4. Task claims

- [x] 4.1 Add `herdr-claim <change> <task-id>...`, which sets `herdr.tasks` on the caller's terminal; verify with `hc get <t> --json` after a call
- [x] 4.2 Add the apply guidance that calls `herdr-claim` to the `operations` of devkit's and the templates' `openspec/config.yaml`; verify an apply run in devkit sets the label

## 5. Layout

- [x] 5.1 Clone herdr-app's `main` layout as `workbench` and check it with `layouts/workbench.test.mjs`; verify `just check`
- [x] 5.2 Add `wb-side` with the sessions list, the projects list and the settings-only footer; verify a session on fram and one on endurance in one list
- [x] 5.3 Keep the projects in `~/.config/herdr-workbench/projects.json` per machine, merged across connected machines; verify an edit in one window shows in a second one
- [x] 5.4 List `pt` popups under their session and open them over the work area; verify with `pt --async` in a session
- [x] 5.5 Add the view stack with the tabs and the board, switched by a project click and a session click; verify both directions
- [x] 5.6 Add the rail with the Files, Version control, Changes, Shared artifacts and Context panels and the project view picker; verify each panel in a session that works in two repositories
- [x] 5.7 Add the Files panel with change marks, the Helix tab and pane, and the context menu; verify with an agent that changed two files
- [x] 5.8 Add the session bar with the agent tab and the Helix buffer tabs, and the Helix keys Alt-F12 and Alt-F8 with the buffers file; verify that closing the last buffer's tab quits hx
- [x] 5.9 Add the Shared artifacts panel and the Context panel with `context-facey-reader`; verify both follow the shown session's agent while hx has the focus
- [x] 5.10 Remove the explorer mod, the old Helix glue and the three `editor.js` copies, and update `modules/herdr.nix`, `just herdr-sync` and `herdr/README.md`; verify `just check`
- [x] 5.11 Remove the mods no layout uses (`wb-sidebar`, `wb-topbar`, `cockpit-tasks`, `cockpit-switch`, `workbench-pane`, `agent-monitor`) from `herdr/mods/`, `modules/herdr.nix`, `just herdr-sync`, `herdr/keys.json` and `herdr/README.md`; verify `just check`
