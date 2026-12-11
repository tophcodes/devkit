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

## 2. File viewer

- [x] 2.1 Probe whether `TextView.markdown` shows images from the herdr-app home; verify by a probe mod and record the answer in this file's design
- [ ] 2.2 Move the copy cache under the herdr-app home and take local files too; verify a Ctrl-click on a local and a remote PNG
- [x] 2.3 Show images and Markdown with relative images in a popup; verify with a remote README that references an SVG
- [ ] 2.4 Open other types with `open` on macOS and `xdg-open` elsewhere; verify a PDF opens on vasa
- [x] 2.5 Update the `remote-links` paragraph in `herdr/README.md`; verify `prose-check` passes

## 3. Board

- [x] 3.1 Add the `idea` schema to devkit's own `openspec/schemas/` and to every template with an `openspec/` folder; verify `openspec schema validate idea` in devkit and a template build in `just check`
- [ ] 3.2 Add the `change-board` mod: read `openspec list --all --json` and `openspec status --all --json` in one `exec`, derive columns, show cards with task progress and the ready-to-archive mark; verify `herdr-app check` and the board for `~/infra`
- [ ] 3.3 List agents on cards from `herdr.change` and jump to the cockpit on click; verify with an agent in a change workspace

## 4. Monitor

- [x] 4.1 Add `herdr-claim <change> <task-id>...`, which sets `herdr.tasks` on the caller's terminal; verify with `hc get <t> --json` after a call
- [ ] 4.2 Add the apply guidance that calls `herdr-claim` to the `operations` of devkit's and the templates' `openspec/config.yaml`; verify an apply run in devkit sets the label
- [ ] 4.3 Add the monitor mod with state, waiting-for-input mark and progress; verify `herdr-app check` and a waiting agent in a hidden tab

## 5. Layout

- [ ] 5.1 Apply the look from design.md to the layout root; verify `herdr-app shot`
- [ ] 5.2 Rework the sidebar into host, space, tab, pane with the new-space picker; verify a space on fram and one on endurance
- [ ] 5.3 Put the cockpit and the board into a stack with the switch at the top centre, the OpenSpec default and the per-space override; verify the override survives a restart
- [ ] 5.4 Build the cockpit column: change tasks, file tree with change marks, read-only diff popup on the parser of powertools git-diff; verify with an agent that changed two files
- [ ] 5.5 Remove the explorer mod, the Helix glue and the three `editor.js` copies, and update `modules/herdr.nix`, `just herdr-sync` and `herdr/README.md`; verify `just check`

## Workflow follow-up

- A separate change removes the Helix overlay in `packages/helix` once nothing uses it.
