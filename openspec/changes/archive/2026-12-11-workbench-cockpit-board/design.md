# Design

## Context

The workbench is a herdr-app layout with mods in `herdr/`, linked into the herdr-app home
of each machine. herdr-core keeps terminals, their labels and their agent states;
herdr-app is one client. A mod draws with gpui-kit, runs programs on any machine through
`exec(…, { on })` and reads files there through `readTextFile(…, { on })`. herdr-app shows
an `image()` only from its own home, and `TextView.markdown` in herdr-app 0.1.21 draws no
images.

## Goals / Non-Goals

**Goals:**
- One layout for agent-first work across machines: sessions, projects, a session's files
  and history, and the OpenSpec changes of a repository.

**Non-Goals:**
- Editing files inside herdr-app. Edits happen through agents or Helix in a terminal.

## Decisions

- **A clone of the shipped layout.** `herdr/layouts/workbench.json` is herdr-app's `main`
  layout cloned with `layout.clone`, and the sidebar and rail mods are `mod.clone` copies of
  the shipped `sheet-side` and `sheet-tabs`. herdr-app's own behaviour (tabs, panes, pane
  headers, settings) stays intact and only the parts the workbench needs change.
- **One space is one session.** A session's projects come from its folders (the space's
  folder and its terminals' `herdr.folder` and `herdr.folders` labels), matched against the
  registered projects on the same machine. A jj workspace counts as its main repository.
- **Projects per machine.** Each machine keeps its projects in its own
  `~/.config/herdr-workbench/projects.json`; a window merges the files of every connected
  machine. A write re-reads the file and writes only if no other window wrote in between,
  so two windows never drop each other's changes.
- **A view stack in the middle.** The stack `view` holds `tabs-view` (the terminals and the
  right panel) and `board-view` (the change board and its detail); `layout.select` switches
  them, so sidebar, session bar, rail and status bar stay mounted.
- **Repository panels follow a project view.** wb-side publishes per space the
  repositories the session works in (`wb-side.sessionProjects`); the picker over the panel
  keeps a pick per space (`wb.repoView`). Files, Version control and Changes show the
  picked repository, in the session's own checkout, so `@` and the change marks are the
  session's.
- **Session panels follow the session's agent.** Shared artifacts, Context, the status bar
  segments and the repository panels' fallback take the agent of the shown space, never
  another space's, also while hx or a shell has the focus (`agent.js`).
- **Helix as the session's editor.** Files open in one hx per session, in a tab or a split
  pane. herdr-core cannot type `:`, so the devkit Helix binds Alt-F12 to `:open` the path in
  a handoff file and Alt-F8 to close the buffer named in a second file, and it writes its
  open buffers to a third file the session bar mirrors.
- **Labels decide, the mods read.** The hooks on the agent's machine resolve the change from
  jj and set `herdr.change`; the board, the sidebar and the Changes panel read labels from
  herdr-core and run nothing across machines for it.
- **The board asks the OpenSpec CLI.** One `exec(…, { on })` runs
  `openspec list --all --json` and `openspec status --all --json`. Every machine that works
  on an OpenSpec repository has the CLI.
- **Promoting an idea.** `openspec new change --schema idea` writes `skip_specs: true` into
  `.openspec.yaml`, because the schema has no specs. Promotion sets `schema: spec-driven`
  and deletes that line; `openspec validate` rejects a change that keeps it next to delta
  specs.
- **One viewer for files.** `remote-links` is the file viewer for all terminals. It copies
  files into `cache/remote-links/` under the herdr-app home, so `image()` can show them,
  and opens other types with `open` on macOS and `xdg-open` elsewhere. It splits Markdown
  at each relative image and puts an `image()` between the parts, sized from the image's
  own size, because `TextView.markdown` draws none. Each click copies into a fresh folder,
  because `image()` keeps showing what it first loaded from a path.

## Contracts

Every workbench mod keeps to these:

- **Mod folders** are kept in `herdr/mods/<name>/`, are linked by `modules/herdr.nix` and
  copied by `just herdr-sync`. A mod cannot import from another mod; a helper two mods
  need is copied, `copies.test.mjs` keeps the copies identical, and `herdr/README.md`
  names each set.
- **Labels**: mods read labels; only the hook scripts and `pt` write them.
- **Colours** are theme names, never hex, so the layout's theme decides them.
- **Remote machines**: every `exec` and file read passes `{ on: machine }` of the space it
  serves. A mod that cannot serve a remote space shows that, and never shows local data in
  its place.
- **Third-party code**: an adapted file keeps its upstream licence header, and
  `herdr/NOTICE` lists each source with its licence.

## Risks / Trade-offs

- [A jj workspace named unlike its change gets no change label] → the session row and the
  board show no progress for it until the workspace or bookmark carries the change's name.
- [herdr-core copies at most 8 MiB] → the viewer refuses larger files with a notification
  (specs/file-viewer).
- [A machine that is not connected cannot be read] → its projects stay in the list, dimmed,
  with the last known values.
