# Proposal

## Why

A Claude Code agent in the herdr workbench runs as a terminal program. Its permission
prompts, menus and pasted images are drawn into the terminal grid, so herdr-app can show them only
as text it cannot act on, and an image a session produces opens only through a file path.
A native view lets herdr-app draw a session's messages, tool calls and prompts as its own
elements.

## What Changes

- herdr-app starts a Claude Code session headless, as
  `claude -p --input-format stream-json --output-format stream-json`, and becomes the
  only interface to it.
- A new view shows the session as chat bubbles with an input field.
- Permission prompts arrive from the session as stream events and appear as native
  controls; the answer goes back on the session's stdin.
- Tool calls appear as collapsible entries in the conversation.
- Images the session reads or writes appear inline. Files on another machine are fetched
  through herdr-core first.
- The terminal Claude Code TUI stays available. This change adds a second way to run an
  agent and removes nothing.

## Capabilities

### New Capabilities

- `agent-chat`: a native herdr-app view that runs one Claude Code session headless and
  shows its conversation, tool calls, permission prompts and images.

### Modified Capabilities

None.

## Impact

- `herdr/`: a new mod for the view and a change to the workbench layout that hosts it.
- `packages/claude-herdr-status`: its labels must also reach a headless session, which has
  no terminal of its own.
- Depends on the stream-json protocol of the Claude Code CLI, which the CLI marks as
  working only with `--print`.

## Out of scope

- Slash commands, session resume, the switch between TUI and chat in a tab, and where
  transcripts are kept. design.md lists them as open questions.
- The remote file opener for images and PDFs from a terminal. That ships with the
  workbench layout change on its own.
