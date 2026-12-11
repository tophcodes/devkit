# herdr workbench

The workbench is a herdr-app layout for working with coding agents, a clone
of herdr-app's shipped `main` layout. The sidebar lists the active sessions,
one herdr space each, above the registered projects. Beside it, the session
bar sits above the shown session's tabs, with a right panel the rail at the
window's right edge opens; a click on a project shows that project's change
board in their place. A row of status segments runs along the bottom. The
OpenSpec specs `workbench`, `change-board`, `jj-panel`, `file-finder`,
`file-viewer`, `status-bar` and `agent-labels` state the behaviour. This
folder mirrors the herdr-app home (`~/.config/herdr-app`):

- `layouts/workbench.json`: the layout. `layouts/workbench.test.mjs` checks
  it against herdr-app's layout rules and the slots the mods expect, because
  herdr-app validates a layout only in a running window.
- `mods/wb-side`: the sidebar's lists, a copy of herdr-app's `sheet-side`.
  The upper list holds the active sessions, one space each: its name, its
  agents' state, the registered projects it works in (else its folder), its
  machine when that is another one, and the tasks of the OpenSpec change its
  agent's `herdr.change` label names as a segmented bar, in one list across
  machines. A machine that is not connected shows its state on each of its
  sessions' rows, or on a line of its own when it shows none; a click there
  connects a rebuilt machine, shows the login steps of one that needs a login,
  or opens the machine settings. A session works in a
  project when one of its folders (the space's folder and its terminals'
  `herdr.folder` and `herdr.folders` labels) lies in the project's
  repository on the same machine; a jj workspace counts as its main
  repository. The lower list holds the projects the person registered: name,
  colour, icon (one of herdr-app's shipped program icons), machine, GitHub
  link and the number of sessions in it. Each machine lists the projects on
  it in its own `~/.config/herdr-workbench/projects.json`. A window reads that
  file on this computer and on every connected machine when it starts, every
  20 seconds while visible and when this computer's file changes, and shows
  all of them as one list, sorted by each project's `order` number, then
  machine, then name, so every window shows the same order. A machine that
  can't be read keeps its last known projects in the list, dimmed. Adding,
  editing or removing a project writes the file on its machine; moving it to
  another machine adds it there and removes it from the old file; a drag
  writes only the moved project's new `order`. A write re-reads the file,
  applies the change to what the file holds and writes the result only if no
  other window wrote in between. The window keeps the combined list in the
  shared state `wb.projects`. A bar in the project's colour marks those the
  active session works in,
  and a drag moves a project in the list. "+" and a project's menu open a
  dialog to add or edit one; its Folder field completes subfolders on the
  chosen machine. "Start new session" in a project's menu runs
  `muster adopt s-<seconds in base 36> --no-handoff` in the project's folder
  on its machine and opens a space running `claude` in the new workspace. A
  click on a session shows its tabs, a click on a project shows that
  project's board. `mods/wb-side/projects.js` holds the matching and
  counting, tested by `projects.test.mjs`. A session's row also lists the
  popup terminals `pt` (`packages/pt`) runs for it, the terminals labelled
  with its id as `pt.space`, by their `pt.title`. The sidebar opens each one
  once as a dialog over the work area when its session is shown; a click on
  its line opens it again. `mods/wb-side/popups.js` holds the matching,
  tested by `popups.test.mjs`.
- `mods/wb-tabs` with `{ part: "tabs" }`: the session bar over the sheet, a
  segmented card for the shown session. Agent stands for the session's agent
  tab. After it, while the session's helix tab runs hx, a horizontally
  scrolling group holds one pill per buffer hx has open, in hx's buffer order:
  the file name, with the path relative to the repository as tooltip. The
  segment of the shown tab takes the sheet's colour and feet; in the group, the
  pill of hx's focused buffer is highlighted while the helix tab shows. A click
  on Agent shows the agent tab, a click on a pill shows the helix tab and
  switches hx to that buffer, and the × a pill shows on hover closes that
  buffer in hx (a modified one stays open with hx's error). The pills mirror
  the buffers file the hx writes (see `mods/cockpit-files`), read on the
  session's machine every second while the window is visible, and on every
  change to its folder on this computer. Without that file the bar shows Agent
  alone. Where empty, the bar drags the window. `session-bar.js` draws it,
  `bar.js` holds its model, tested by `bar.test.mjs`.
- `mods/wb-tabs`: the rail at the window's right edge, started from herdr-app's
  `sheet-tabs`; the window has no tab row. The rail holds the window buttons
  where the window draws none, the button that shows a hidden sidebar, and
  the panel buttons, hidden while the board shows. A project click in the
  sidebar switches the view from the tabs to the board, named by the shared
  state `change-board.project`: `mods/change-board`, headed by the project's
  mark and name, shows its OpenSpec changes in the columns idea, proposed, in
  progress and archived, side by side, and `mods/change-issue` beside it shows
  the change whose card was clicked, kept in the shared state
  `change-board.selected`. A click on a session returns to the tabs, and so
  does any other change of the shown tab within the space. The upper three
  panel buttons show a repository of the session: Files shows
  `mods/cockpit-files`, Version control `mods/jj-history`, and Changes
  `mods/change-issue` with a change picker. Above them the project view
  picker, `mods/wb-side` with `{ part: "repo-picker" }`, names the repository
  they show: one of the repositories the session works in, which wb-side
  publishes per space in the shared state `wb-side.sessionProjects` with the
  session's checkout in each. A pick from its list holds per space in the
  shared state `wb.repoView`; without one, the panels show the repository the
  focused terminal works in, else the session's first. `repo-view.js` holds
  that choice; wb-side, change-issue, cockpit-files and jj-history hold
  identical copies of it. The change picker lists the shown repository's
  changes. It starts on the change the focused terminal's `herdr.change` label
  names when that terminal works in the shown repository and follows that
  label, until the person picks another change by hand; its pick is the shared
  state `openspec-panel.selected`. change-issue lays a change out like a GitHub
  issue in one column: the stage and task progress, the agents labelled with
  the change, its artifacts, the proposal, the tasks as a checklist, and the
  design and spec deltas. change-board and change-issue hold `board.js`; keep
  the copies identical. A fourth panel button, Artifacts, shows
  `mods/session-artifacts` in the right panel, without the project view
  picker.
- `mods/remote-links`: the layout's file viewer and link handler. A Ctrl-click
  on a file in any terminal, on this machine or another one, opens an image, a
  Markdown file or a text file in a dialog: the Markdown file with its relative
  images in place, the text file read-only with syntax colours. A text file is
  one of at most 1 MiB whose extension or name `text.js` lists and whose first
  KiB holds no NUL byte. Binary and unknown types open in the system viewer:
  `open` on macOS, `xdg-open` elsewhere. herdr-core copies a remote file into `cache/remote-links/` in the
  herdr-app home first and refuses one above 8 MiB. A Ctrl-click on a
  localhost URL in a terminal on another machine opens it against that
  machine's tailnet hostname.
- `mods/sb-limits`, `mods/sb-context`, `mods/sb-machines`, `mods/sb-session`:
  the bottom bar's segments. sb-limits, sb-machines and sb-session draw a chip
  in the bar and open their detail as a popup above the bar, aligned to the
  chip. sb-limits shows the newest `claude.limits` label of any agent
  in the look of the usage-limits mod (herdr-usage-limits): usage bars with a
  pace tick, narrowed down to the percent alone where its block is too small.
  sb-context shows the session agent's `claude.context` label as a pill of the
  context-monitor mod (herdr-context-monitor); a click on it toggles the right
  panel's Context panel. With `part: "model"` it shows that agent's
  `claude.model` label at the bar's right end. sb-session shows the
  shown space's name, the repositories of its muster session and its agent's
  folder; it runs `muster ls --json` on the space's machine when the shown
  space changes and every minute. sb-machines runs one script per machine
  every 10 seconds while the window is active and keeps the figures in shared
  state `sb-machines.stats`. sb-limits, sb-machines and sb-session hold
  `segment.js` and `anchor.js`, and sb-limits, sb-context and sb-session hold
  `format.js`; keep the copies identical. The session's agent is the agent of
  the shown space: the focused terminal or agent when it belongs to that
  space, else the space's first agent without a parent terminal. `agent.js`
  picks it, tested by `sb-session/agent.test.mjs`; sb-context,
  context-facey, session-artifacts, cockpit-files and jj-history hold
  identical copies, so a focused hx or shell never switches these panels to
  another space's agent.
- `mods/cockpit-files`: the tree of the project view's repository, on its
  machine (the session agent's repository before wb-side published one), with
  every file changed since the session's first write marked. A
  click on a file opens it in the session's helix tab: the first click opens a
  tab named helix in the session's space, running `hx` in the repository
  folder on the session's machine; later clicks open the file in that hx and
  show the tab. A helix tab whose hx has exited is closed and opened anew. Its
  terminal carries the label `wb.helix-tab=<space id>`. A Ctrl-click (Cmd-click
  on macOS) opens the file in the session's helix pane instead: the first one
  splits a pane running `hx` off the session's agent, to the right; later ones
  open the file in that hx while it runs, and focus it. The pane's terminal
  carries the label `wb.helix=<space id>`. Each hx is the devkit helix
  (`packages/helix`) started with `HERDR_OPEN` naming a handoff file of its
  own: the mod writes the path to that file and presses Escape and Alt-F12,
  which runs `:open` on it, because herdr-core cannot type ":". Such an hx
  keeps the paths of its open buffers and its focused one in
  `$HERDR_OPEN.buffers`, and Escape and Alt-F8 close the buffer whose path is
  in `$HERDR_OPEN.close`. The tab's handoff file lies in a folder of its own
  under `/tmp`, so a window can watch it. A click on a deleted file opens its
  diff in `mods/diff-view`. `helix.js` holds the starting, finding, opening
  and closing, tested by `helix.test.mjs`; `mods/wb-tabs` and
  `mods/session-artifacts` hold copies of it. `helixopen.js` runs an open
  against the window, one at a time per space, so a second click reuses the
  hx the first one starts; `mods/session-artifacts` holds a copy of it.
  A right click on a file opens a menu: Open in helix (the tab), Open in helix
  pane, Open in default app, View diff, View diff in helix, Show in
  folder, Copy path and Show on GitHub; on a folder: Show in folder and Copy
  path. The two diff entries are greyed out for a file unchanged since the
  session's base. View diff in helix writes the file's diff from the base
  (diff-view's command) to a `.diff` file under `/tmp` on the repository's
  machine and opens it in the helix pane. Show in folder is greyed out for a
  repository on another machine. Show on GitHub opens the file at the newest
  commit of the checkout that is on `origin` (jj: in
  `::@ & ::remote_bookmarks(remote=exact:"origin")`, git: the fork point with
  the upstream, else with `origin/HEAD`), named by a remote bookmark there,
  else by its id; it is greyed out with the reason when the repository has no
  GitHub remote or no such commit holds the file. `menu.js` holds the menu and
  the lookup, tested by `menu.test.mjs`. It holds copies of
  `vcs.js` from `mods/jj-history`, of `patch.js` from `mods/diff-view`, of
  `system.js` from `mods/session-artifacts`, of `github.js` from
  `mods/wb-side`, and of `link.js`, `markdown.js` and `text.js` from
  `mods/remote-links`; keep the copies identical.
- `mods/diff-view`: a read-only unified diff in a dialog, from `jj diff --git`
  in a jj repository and `git diff` elsewhere.
- `mods/quick-actions`: saved commands per project, a project being the
  focused space's folder on the space's machine. A segment of the bottom bar
  opens the project's list. An action runs its command in `sh` in that folder
  on that machine, in one of two ways: in a new tab of the space, where the
  person's shell takes over when the command ends, or as a background job
  (`hc run --bg`). The list shows each job's state; a click on it shows the
  output, and Stop ends a running job. The segment checks running jobs every
  two seconds, keeps a finished job's output and posts a toast. A dialog adds,
  changes and removes actions. The actions are kept in
  `data/quick-actions/actions.json` in the herdr-app home of the window's
  machine, which people may also edit by hand.
- `mods/file-finder`: a popup that finds a file of the focused space's
  repository by a fuzzy query and opens it in that file viewer.
  `ctrl-shift-f` (`mod.open:file-finder`) opens and closes it. Up and Down
  select a file, Enter opens it and Esc closes the popup. On an empty query
  the files opened through it come first, kept per machine and repository
  root in the shared state `file-finder.recent`. The space's machine lists
  the files with `rg --files`. When a repository has more files than one
  reply holds, every pause in typing asks that machine for the matching
  files. `link.js`, `markdown.js` and `text.js` exist in `remote-links` and
  in `file-finder`, which calls the viewer's `handleLink`. Keep the copies
  identical.
- `mods/session-artifacts`: the file paths and URLs the session's Claude Code agent
  wrote in its answers, newest mention first, each once. It reads
  the transcript the agent terminal's `claude.transcript` label names, on the
  agent's machine, while the block is on screen: from where the last read
  ended, when the agent's state changes and every 15 seconds. Only the
  assistant's text counts, not tool calls, tool results or the person's
  messages; a path counts when its file name has an extension.
  `artifacts.js` holds the reading and parsing, tested by
  `artifacts.test.mjs`. A click opens a file through the file viewer's
  `handleLink`, as a Ctrl-click in the agent's terminal would, and a URL in
  the browser; a loopback URL from another machine goes through the viewer
  too. A pin on hover, or Pin in the right-click menu, also lists the entry
  in a Pinned group on top, kept per machine and Claude session id in the
  shared state `session-artifacts.pins`. The right-click menu of a file
  offers Open in helix and Open in helix pane, which open it in the agent
  space's helix tab or pane as `mods/cockpit-files` does, on the session's
  machine. They are greyed out for a file that does not exist or whose first
  8 KiB hold a NUL byte, which the session's machine checks when the menu
  opens. It holds copies of `link.js`, `markdown.js` and `text.js` from
  `mods/remote-links`, and of `helix.js` and `helixopen.js` from
  `mods/cockpit-files`; keep the copies identical.
- `mods/context-facey`: the Context panel, the fifth panel button of the rail
  and the second of the session's. It shows what the session agent's session
  has put into its context, as recorded in the session's history: an estimated
  token count per category (prompts, tool calls, tool results, replies,
  compaction), a timeline of the events with a search and a Largest sort, and
  a preview of the clicked event's text. Replay through an event shows the
  breakdown and the input tokens the model reported as of that event; live
  usage stays with the status bar's sb-context and sb-model segments. Expand
  opens the panel as a dialog. The panel runs `context-facey-reader` on the
  agent's machine every five seconds while it is on screen. For a Claude Code
  session it passes the transcript its terminal's `claude.transcript` label
  names; for other sessions, or a session picked by hand, the reader finds
  the history file. `packages/context-facey-reader` holds that reader, a
  Python program that reads Claude Code, Codex, Grok Build and Antigravity
  CLI histories, and modules.nixos.herdr installs it. `target.js` (which
  session and machine), `session-controller.js` (requests and replay) and
  `model.js` (categories and totals) hold the logic its tests cover.
- `mods/agent-chat`: a Claude Code session as a conversation, one session per
  tab, opened as a tab of its own with
  `herdr-app do tab.new --mod agent-chat --name chat`. The view starts
  `claude -p` with stream-json input and output in a herdr-core terminal of
  the tab, on the space's machine and in the space's folder. `relay.sh` runs
  in that terminal: it feeds the session's stdin from a named pipe and appends
  its stdout to `out.jsonl`, both in `~/.cache/agent-chat/<tab>/` on that
  machine. The view writes a line with one `exec` and reads the file with an
  `exec` that waits up to ten seconds for new bytes. A view opened later
  finds the terminal by its `agent-chat.session` label and reads the whole
  conversation from the file. The `claude-herdr-status` hooks label the
  terminal and report the session's state, so the agent lists show it like a
  terminal session; the relay reports `blocked` while a permission prompt
  waits. Each message gets a bubble, and an answer's bubble grows while it
  streams. A tool call shows as a chip with the tool and what it works on; a
  click opens its input (an edit as a diff) and its result. A permission
  prompt shows as a card above the box: Allow runs the call, Deny sends the
  session a refusal. An image file a message names by its absolute path, or
  one a Read call reads, shows under the message, at most four per message:
  the view copies it from the session's machine into the file viewer's cache
  with `cachedImage` from `link.js`. It holds copies of `link.js`,
  `markdown.js` and `text.js` from `mods/remote-links`; keep the copies
  identical. After each turn the view asks the session for its
  context breakdown and keeps the answer in the shared state
  `agent-chat.context.<terminal>`. In the box, Enter sends the text as one
  message and Shift+Enter starts a new line; `pane.go` onto the view puts
  the keyboard in the box. The prop `fixture` shows a capture from
  `fixtures/` with no session. `model.js` (events to rows) and `session.js`
  (the relay snippets and the stream-json lines) hold the logic their tests
  cover.
- `keys.json`: the `layout:workbench` section, merged into the herdr-app
  `keys.json`. herdr-app and Toph edit that file, so it stays a real file.

A machine links the layout file and the mod folders into its herdr-app
home as symlinks to a devkit checkout, so an edit in the checkout reloads the
running window. herdr-app writes `jsconfig.json` and `*.d.ts` into each mod
folder; `.gitignore` keeps them out.

The labels the workbench mods read come from `claude-herdr-status`, the Claude Code
hook script in `packages/claude-herdr-status`; its `hooks` attribute holds the
Claude Code hooks that run it. Every machine a tab's terminals run on imports
the NixOS module `modules.nixos.herdr`: it installs jj, git and the Helix from
`overlays.helix` (`packages/helix`), registers those hooks for every Claude
Code session there, and can start herdr-core at boot.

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
`just herdr-sync <ssh-host>`: it copies the layout file and the mod
folders into the remote herdr-app home over SSH on every change, and the
running window there reloads. The copies replace the links on that machine;
`ln -sfh` restores them afterwards.

The Version control panel is the mod `mods/jj-history`. It shows the jj
history of the project view's repository, read in the session's checkout on
its machine, so `@` is the session's working copy. Before wb-side published the
session's repositories, it shows the session agent's repository: the folder its
terminal's `herdr.folder` label names, on the machine of the agent's space. A switch at the top picks one of three views. Agent's
work shows the commits from where `@` forked off the trunk up to `@`. jj log
shows the revset `jj log` uses without arguments in that folder. Operations
lists the operation log. A commit row carries the change ID, the first line of
the description, the bookmarks and a `<name>@` marker for each workspace whose
working copy the commit is; a click opens the commit's changes against its
first parent in `diff-view`. The tab reads with `--ignore-working-copy`, so it
never snapshots a working copy or adds an operation, and `@` shows as of jj's
last snapshot. It reads only while it is on screen: a local repository again
on every new operation, a remote one every 10 seconds. Each view shows at most
500 entries. `mods/cockpit-files` holds a copy of its `vcs.js`; keep the
two identical.

After a change, run `herdr-app check` on each changed mod folder.
`copies.test.mjs` fails when two copies of a shared helper differ; a new
set of copies goes into its list and into this file.
