# Design

## Context

The workbench runs every Claude Code agent as a TUI in a herdr-core terminal. The
`claude-herdr-status` hooks report the agent's state as OSC 7501 to that terminal and
label it with its repository; the agent lists in herdr-app read both. A herdr-app mod
draws native elements (gpui-kit), runs programs on any machine through `exec(…, { on })`
and reads files there through `readTextFile(…, { on })`. `image()` shows only files under
the herdr-app home.

## Goals / Non-Goals

**Goals:**
- One session per chat view, on the machine of the tab's space.
- Prompts and images as native elements (see specs/agent-chat).

**Non-Goals:**
- Replacing the TUI. Both kinds of session stay available.
- Agents other than Claude Code.

## Decisions

- **Headless stream-json over a skin on the TUI.** The view starts
  `claude -p --input-format stream-json --output-format stream-json` and owns its stdin
  and stdout. Rejected: rendering the transcript JSONL of a TUI session and typing input
  with `hc send`, because permission prompts and menus would stay terminal-only.
- **Permission prompts answered by the host.** The session runs with
  `--permission-prompts host --permission-prompt-tool stdio`, so each prompt arrives as a
  `control_request` of subtype `can_use_tool` and the view answers with a
  `control_response`. With `--permission-prompts host` alone the session denies every
  prompt itself. `--permission-prompt-tool stdio` is absent from `claude --help`; the
  Agent SDK passes it, and the fixtures record the Claude Code version it was observed
  with. Rejected: `--permission-prompts none`, which denies every prompt.
- **The session runs inside a herdr-core terminal.** The terminal carries the
  process, its labels and its OSC 7501 state, so the agent lists show a chat session like
  any other agent. The view reads and writes the stream through that terminal's program.
  Rejected: a bare `exec` per message, which keeps no process between messages.
- **A relay bridges the stream to files.** The terminal runs a POSIX shell relay that
  starts the session with a named pipe as its stdin and appends its stdout to a file, both
  in a folder of the session on its machine. The view writes a line with one `exec` that
  appends to the pipe, and reads with an `exec` that prints the file from a byte offset
  and waits up to ten seconds for new bytes. The relay holds the pipe open, so the session
  never reads end-of-file between two messages. The same calls work on every machine
  herdr-core reaches. A view that opens later reads the whole conversation from the file,
  because `--replay-user-messages` writes the user's messages there too. The
  `claude-herdr-status` hooks report the session's state and labels, because the relay is
  the session's first ancestor whose stdin is the terminal. The relay reports `blocked`
  itself when a `can_use_tool` request arrives, because that request fires no hook.
  Rejected: `hc send`, which pastes text into a terminal that echoes it and limits a
  line's length, and `hc read`, which returns the screen in place of the byte stream.
- **Remote images through herdr-core.** The view copies an image file into a cache folder
  under the herdr-app home as a tar stream from `hc exec --on <machine>`, and shows it from
  there; a local file gets copied too, because `image()` draws files under that home only.
  `hc file read` refuses binary files.
  The remote file opener of the workbench uses the same cache. Rejected: scp, which needs
  SSH access from the window's machine to every agent machine.
- **UI rebuilt after flockbook.** Bubbles, Markdown blocks, tool chips, approval cards,
  the composer and the virtual list with height estimates follow flockbook's herdr-app
  mod (MIT), fed from stream-json events. Rejected: flockbook's own data layer, a Rust
  sidecar installed by `curl | sh` that reads TUI transcripts and scrapes terminal
  screens for prompts.
- **Context breakdown on request.** The view sends Claude Code's `get_context_usage`
  control request after each turn and keeps the answer in shared state
  `agent-chat.context.<terminal>`.

## Risks / Trade-offs

- [The stream-json control messages for permission prompts are documented for the Agent
  SDK, not as a CLI contract] → pin the Claude Code version the view is tested against and
  check the protocol on each update.
- [A view that crashes leaves a headless session without a reader] → the terminal keeps
  the process; reopening the view attaches to it.
- [Long sessions make a long conversation] → the view renders with a virtual list.

## Open Questions

- Slash commands: which ones the view offers and how it sends them.
- Session resume: whether the view lists earlier sessions and resumes one.
- Switching a tab between TUI and chat for the same session.
- Where transcripts are kept beyond Claude Code's own session files.
