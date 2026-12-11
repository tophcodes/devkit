# Design

## Context

The workbench is a herdr-app layout with mods in `herdr/`, linked into the herdr-app home
of each machine. herdr-core keeps terminals, their labels and their agent states;
herdr-app is one client. The `claude-herdr-status` hooks already set `herdr.folder`,
`herdr.folders` and `herdr.bases` on an agent's terminal. The `remote-links` mod copies a
remote file through herdr-core into `~/.cache/herdr-remote/` and opens it with
`xdg-open`, which macOS lacks. herdr-app shows an `image()` only from its own home, and
renders Markdown with `TextView.markdown`.

## Goals / Non-Goals

**Goals:**
- One layout for agent-first work that turns into a change board in OpenSpec projects.

**Non-Goals:**
- Editing files inside herdr-app. Edits happen through agents or a terminal.
- Removing the Helix overlay package.

## Decisions

- **One layout, a stack in the middle.** The area beside the sidebar is a `stack` node
  with the children `cockpit` and `board`; `layout.select` switches them. Sidebar, monitor
  and status line stay mounted across the switch. Rejected: two layouts switched with
  `layout.switch`, which starts every mod again.
- **Per-space override in shared mod state.** The switch writes `{space: view}` to shared
  state; the stack's own remembered child only applies to the shown space. Rejected:
  a file in the project, which would put a viewer preference into the repository.
- **Labels decide, the mods read.** The hooks on the agent's machine resolve the change
  from jj and set `herdr.change` and `herdr.touched`. The board and the monitor read
  labels from herdr-core and run nothing across machines for it. Rejected: the board
  asking jj on every machine on each refresh.
- **The board asks the OpenSpec CLI.** One `exec(…, { on })` runs
  `openspec list --all --json` for task counts and archived changes and
  `openspec status --all --json` for each change's schema. Every machine that works on
  an OpenSpec repository has the CLI. Rejected: parsing `.openspec.yaml` and `tasks.md`
  in the mod, which duplicates the CLI's rules.
- **Agents claim tasks with a CLI.** `herdr-claim <change> <task-id>...` sets
  `herdr.tasks` on the caller's terminal. The `operations` guidance for apply in a
  repository's `openspec/config.yaml` tells the agent to call it before its first task.
  Rejected: mirroring Claude Code's todo list, which does not show up reliably.
- **Status precedence**: archived, idea, in progress, proposed (specs/change-board).
- **Promoting an idea.** `openspec new change --schema idea` writes `skip_specs: true`
  into `.openspec.yaml`, because the schema has no specs. Promotion sets
  `schema: spec-driven` and deletes that line; `openspec validate` rejects a change that
  keeps it next to delta specs.
- **One viewer for files.** `remote-links` becomes the file viewer for all terminals. It
  copies remote files into a cache under the herdr-app home, so `image()` can show them,
  and opens other types with `open` on macOS and `xdg-open` elsewhere.
- **Markdown images by splitting.** `TextView.markdown` in herdr-app 0.1.21 draws no
  images, whether the path is relative to the herdr-app home, absolute or a `file:` URL.
  The viewer splits the text at each relative image and puts an `image()` between the
  parts. An `image()` reserves no height of its own, so the viewer reads each image's
  size (`file` for raster images, the SVG's attributes) and sizes its box.
- **One cache folder per click.** `image()` keeps showing the file it first loaded from a
  path, even after the file changes. Each click copies into a fresh folder, and a copy
  older than a day goes on the next click.
- **The explorer and the Helix glue go.** The cockpit column and the read-only popup
  replace them. The three copies of `editor.js` go with them.
- **Look: soft cards with visible borders.** A sans UI font, rounded blocks on a canvas
  set apart from them, and a 1 px border on every card and block. Rejected: a dense
  terminal-like look with a monospace UI, and a character theme in the manner of `win98`.

- **Look and skeleton after flockbook.** The layout follows flockbook's herdr-app layout
  (MIT): a stack of screens under a top bar, one mod per view chosen through props,
  rounded raised cards with 1 px borders. Its code is rebuilt where our data differs,
  and every adapted file keeps the upstream notice.
- **Diff popup after powertools' git-diff.** The read-only diff popup reuses the patch
  parser, line wrapping and syntax colouring of herdr-powertools' git-diff
  (Apache-2.0), fed by `jj diff --git` or `git diff`. Staging and review notes are left
  out.

## Contracts

Every workbench mod, including those of the changes `workbench-status-bar`,
`file-finder`, `quick-actions`, `jj-panel` and `agent-chat-view`, keeps to these:

- **Mod folders** are kept in `herdr/mods/<name>/`, are linked by `modules/herdr.nix` and
  copied by `just herdr-sync`. A mod cannot import from another mod; a helper two mods
  need is copied, and the copies stay identical.
- **Labels** on agent terminals: `herdr.folder`, `herdr.folders`, `herdr.bases`,
  `herdr.change`, `herdr.touched`, `herdr.tasks`, and from the status line
  `claude.context` (used percent) and `claude.limits` (JSON with the 5 hour and weekly
  windows). Mods read labels; only the hook scripts write them.
- **Shared state keys** carry the mod name as prefix (`board.override`,
  `status-bar.expanded`).
- **Status bar slots**: the bottom bar is one block holding a row of segments; each
  segment is a mod with `place: none` that draws at most 28 px high and opens its
  detail as a popup through `openOverlay`.
- **Colours** are theme names (`accent`, `border`, `surface`, `chrome`, `muted`,
  `ansi1`..`ansi15`), never hex, so the layout's theme decides them.
- **Remote machines**: every `exec` and file read passes `{ on: machine }` of the space
  it serves. A mod that cannot serve a remote space shows that, and never shows local
  data in its place.
- **Third-party code**: an adapted file keeps its upstream licence header, and
  `herdr/NOTICE` lists each source with its licence.

## Risks / Trade-offs

- [A jj workspace named unlike its change gets no card link] → the touched label shows the
  agent's writes, and a rename fixes it.
- [Two CLI runs per refresh on a remote machine] → both run in one `exec`, and the board
  refreshes on a folder watch, polling only for remote spaces.
- [herdr-core copies at most 8 MiB] → the viewer refuses larger files with a
  notification (specs/file-viewer).
