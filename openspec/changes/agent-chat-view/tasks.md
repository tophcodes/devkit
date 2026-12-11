# Tasks

## 1. Protocol probe

- [x] 1.1 Run `claude -p --input-format stream-json --output-format stream-json --permission-prompts host` by hand, send two user messages and answer one permission prompt on stdin; verify by keeping the captured event stream as a fixture under `herdr/mods/agent-chat/fixtures/`
- [x] 1.2 Record the Claude Code version the fixture comes from in the fixture's folder; verify the version string is present

## 2. Session in a terminal

- [x] 2.1 Start the headless session in a herdr-core terminal on the space's machine, in the space's folder; verify with `hc ls` that it runs there
- [ ] 2.2 Report the session's state as OSC 7501 and its repository labels, as `claude-herdr-status` does for a TUI session; verify the agents list shows the session with its state

## 3. Conversation view

- [x] 3.1 Add the `agent-chat` mod with message bubbles and an input field, fed from the fixture; verify `herdr-app check herdr/mods/agent-chat` passes
- [ ] 3.2 Connect the mod to a live session: Enter sends a user message, streamed parts grow one bubble; verify by a round trip in the running window
- [ ] 3.3 Show tool calls as collapsed entries that expand to input and result; verify with a file edit in a live session

## 4. Prompts and images

- [ ] 4.1 Show permission prompts as allow and deny controls and send the answer back; verify the agent counts as waiting for input in the agents list until answered
- [ ] 4.2 Show images inline, fetching remote ones through `hc file read --on` into the shared cache; verify with a PNG written by a session on another machine
- [ ] 4.3 Request `get_context_usage` after each turn and keep the answer in shared state `agent-chat.context.<terminal>`; verify the shared state lists the categories after a turn in a live session

## 5. Documentation

- [ ] 5.1 Describe the chat view and its keys in `herdr/README.md`; verify `prose-check herdr/README.md` passes

## Workflow follow-up

- design.md's open questions (slash commands, resume, TUI/chat switch, transcript storage) get their own changes once the view runs.
- The image cache comes from the workbench change that adds the remote file opener.
