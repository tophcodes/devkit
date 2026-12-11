# herdr workbench

The workbench is a herdr-app layout for working with coding agents: a tab bar
with an editor and an explorer per tab, pane headers, and the explorer sidebar
that shows a tab's repository and its history since the session's first write.
This folder mirrors the herdr-app home (`~/.config/herdr-app`):

- `layouts/workbench.json`: the layout.
- `mods/explorer`, `mods/workbench-tabs`, `mods/workbench-pane`: its mods.
  `editor.js` exists in all three, because a mod cannot import from another
  mod's folder. Keep the three copies identical.
- `mods/remote-links`: the layout's file viewer and link handler. A Ctrl-click
  on a file in any terminal, on this machine or another one, opens an image or
  a Markdown file in a dialog, with the Markdown file's relative images in
  place, and any other file in the system viewer: `open` on macOS, `xdg-open`
  elsewhere. herdr-core copies a remote file into `cache/remote-links/` in the
  herdr-app home first and refuses one above 8 MiB. A Ctrl-click on a
  localhost URL in a terminal on another machine opens it against that
  machine's tailnet hostname.
- `keys.json`: the `layout:workbench` section, merged into the herdr-app
  `keys.json`. herdr-app and Toph edit that file, so it stays a real file.

A machine links the layout file and the four mod folders into its herdr-app
home as symlinks to a devkit checkout, so an edit in the checkout reloads the
running window. herdr-app writes `jsconfig.json` and `*.d.ts` into each mod
folder; `.gitignore` keeps them out.

The labels the explorer reads come from `claude-herdr-status`, the Claude Code
hook script in `packages/claude-herdr-status`; its `hooks` attribute holds the
Claude Code hooks that run it. Every machine a tab's terminals run on imports
the NixOS module `modules.nixos.herdr`: it installs jj, git and the Helix from
`overlays.helix` (`packages/helix`), registers those hooks for every Claude
Code session there, and can start herdr-core at boot. That Helix binds the
keys the mods press, in an hx started with `HERDR_OPEN` set: `alt-f12` opens a
file, `alt-f11` loads the `herdr` theme, `alt-f10` runs `:diff-base` and
`alt-f9` runs `:diff-base-file`. The explorer sets the commit the tab's hx
diffs against from the range it marks, and opens a file as a read-only
snapshot when the range ends below the working copy.

Every agent session works in a jj workspace and bookmark of its own, and
muster creates both. The module installs muster from devkit's `muster` input
and registers two of its hooks for every Claude Code session on the machine,
in a second managed settings drop-in. The write gate runs before every write.
On a session's first write into a checkout of the human's own, it tells the
agent how to move into a session. The Stop hook records the background work
still in flight at the end of each turn; it exits with 1 on every failure,
because Claude Code reads exit 2 as "do not stop". The option
`devkit.herdr.muster.sessionPlaces` maps a repository tree to the folder its
sessions go to. The module sets `MUSTER_SESSION_PLACES` from it for shells and
in the drop-in's `env` for Claude Code, so both create and find sessions in
the same folders.

herdr-app on macOS does not reload a mod when a file behind a linked folder
changes. To work on the mods against such a machine, run
`just herdr-sync <ssh-host>`: it copies the layout file and the four mod
folders into the remote herdr-app home over SSH on every change, and the
running window there reloads. The copies replace the links on that machine;
`ln -sfh` restores them afterwards.

After a change, run `herdr-app check` on each changed mod folder.
