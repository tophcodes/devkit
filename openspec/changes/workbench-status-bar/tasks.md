# Tasks

## 1. Labels

- [x] 1.1 Make `claude-statusline` set `claude.context` and `claude.limits` when a value changed; verify with `hc get <t> --json` in a running session

## 2. Bar and segments

- [ ] 2.1 Add the status bar mod holding a row of segments; verify `herdr-app check` and a screenshot of the bar
- [ ] 2.2 Add the limits segment and popup; verify against `~/.cache/claude-code-usage.json`
- [ ] 2.3 Add the context segment and popup with the total; verify by switching between two agents
- [ ] 2.4 Add the machines segment and popup for Linux and macOS; verify with endurance, fram and vasa listed

## 3. Breakdown

- [ ] 3.1 Show the category breakdown from `agent-chat.context.<terminal>`; verify with a fixture until change `agent-chat-view` provides live data

## Workflow follow-up

- Task 3.1 becomes testable live once `agent-chat-view` group 4 is done.
